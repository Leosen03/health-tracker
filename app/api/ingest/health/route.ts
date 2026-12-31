import { DAYS_BACK, dayAt } from "../../../../empfang/faellig";
import { type Samples, parseSamples, sleepOf } from "../../../../empfang/messungen";
import { type HealthMetric, type Reading, healthMetrics, hoursOf } from "../../../../empfang/messwerte";
import { splitSegments } from "../../../../empfang/pruefen";
import { isTooFast, readWorkouts, saveHours, saveIngest, savePulse } from "../../../../empfang/speichern";
import { broken, checkKey, fail, logError, readText, reply, unauthorized } from "../../../../empfang/zugang";
import { kcalOf, pulseOf } from "../../../../training/puls";

/** Nimmt die Messungen an, die `GET /api/ingest/next` unter `read` verlangt hat: den Schlaf und alles aus `healthMetrics`. */
export async function POST(request: Request) {
  try {
    const access = await checkKey(request);
    if (!access) return unauthorized();
    if (await isTooFast(access.person)) return fail(429, "RATE_LIMITED", "Zu viele Übertragungen. Bitte in zehn Minuten noch einmal senden.");
    const text = await readText(request);
    if (text === null) return fail(413, "PAYLOAD_TOO_LARGE", "Das Paket ist zu groß.");
    const parsed = parseSamples(text);
    if ("error" in parsed) return fail(422, "VALIDATION_ERROR", parsed.error);

    const { type, timeZone } = parsed.data;
    const metric = healthMetrics.find((item) => item.type === type);
    if (metric) return await saveValues(access, metric, parsed.data);
    const sleepSegments = type === "Sleep" ? sleepOf(parsed.data) : [];
    // Nichts zu speichern ist kein Fehler: keine Messung an dem Tag, oder ein Wert, für den es noch keine Tabelle gibt.
    if (!sleepSegments.length) return reply(200, { acceptedCount: 0, rejected: [] });
    const { accepted, rejected } = splitSegments({ timeZone, dailyMetrics: [], sleepSegments }, new Date());
    if (!(await saveIngest(access.keyHash, timeZone, [], accepted, rejected.length))) return unauthorized();
    return reply(200, { acceptedCount: accepted.length, rejected });
  } catch (error) {
    return broken(error);
  }
}

type Access = { keyHash: string; person: string };
type Saved = Parameters<typeof savePulse>;

/** Was zu einem Training gehört, nur davon bleiben einzelne Messungen. */
const inWorkouts = {
  heart_rate: (id: string, from: number, seconds: number, readings: Reading[]): [Saved[1], Saved[2]] => {
    const pulse = pulseOf(readings, from, seconds);
    return [pulse ? [{ workout_id: id, ...pulse }] : [], []];
  },
  active_kcal: (id: string, from: number, seconds: number, readings: Reading[]): [Saved[1], Saved[2]] => {
    const kcal = kcalOf(readings, from, seconds);
    return [[], kcal ? [{ workout_id: id, kcal }] : []];
  },
};

/** Geht das schief, sollen wenigstens die Stundenwerte ankommen. Jeder Tag kommt zweimal, das zweite Mal holt es nach. */
async function saveToWorkouts({ keyHash, person }: Access, metric: keyof typeof inWorkouts, readings: Reading[]) {
  if (!readings.length) return;
  const starts = readings.map(({ start }) => start).sort((a, b) => a - b);
  try {
    // Ein Training dauert höchstens zwölf Stunden, es kann also am Vortag begonnen haben.
    const workouts = await readWorkouts(person, starts[0]! - 12 * 3_600_000, starts.at(-1)!);
    const found = workouts.map(({ id, started_at, seconds }) => inWorkouts[metric](id, Date.parse(started_at), seconds, readings));
    const [pulse, kcal] = [found.flatMap(([one]) => one), found.flatMap(([, one]) => one)];
    if (pulse.length || kcal.length) await savePulse(keyHash, pulse, kcal);
  } catch (error) {
    logError(error);
  }
}

async function saveValues(access: Access, metric: HealthMetric, data: Samples) {
  const { day, timeZone } = data;
  const now = new Date();
  // Verlangt werden nur vergangene Tage. Einer mehr, falls zwischen Frage und Antwort Mitternacht war.
  if (day > dayAt(now, timeZone, 1) || day < dayAt(now, timeZone, DAYS_BACK + 1)) return reply(200, { acceptedCount: 0, rejected: [] });
  const { hours, readings, unknownUnits, unreadable } = hoursOf(metric, data);
  if (unknownUnits.length) {
    const names = unknownUnits.map((unit) => (/^[\p{L}\d%°/·⋅.*()²_ -]{0,20}$/u.test(unit) ? `„${unit}“` : "(unlesbar)"));
    console.error(`Empfang: ${metric.type} mit unbekannter Einheit ${names.join(", ")}`);
  }
  if (unreadable) console.error(`Empfang: ${metric.type} mit ${unreadable} unlesbaren Zahlen`);
  // Ein halber Tag ersetzt keinen ganzen. Nicht als Antwort vermerkt: Kennt der Server die Schreibweise später, fragt er noch einmal.
  if (unknownUnits.length || unreadable) return reply(200, { acceptedCount: 0, rejected: [] });
  if (metric.metric in inWorkouts) await saveToWorkouts(access, metric.metric as keyof typeof inWorkouts, readings);
  if (!(await saveHours(access.keyHash, timeZone, metric.metric, day, metric.unit, hours))) return unauthorized();
  return reply(200, { acceptedCount: hours.length, rejected: [] });
}
