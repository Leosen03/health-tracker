// Holt Tageswerte aus Garmin Connect und rechnet sie in unsere Messwerte um. Speichert und protokolliert nichts.
// Bricht den Build ab, falls diese Datei je in den Browser gelangen würde.
import "server-only";
import { shiftDay } from "../heute/rechnen";

const SERVER = "https://personal.connectapi.garmin.com";

/** Nur Browsertests stellen auf einen Nachbau auf diesem Rechner um. Jede andere Adresse gilt nicht, sonst ginge der Schlüssel dorthin. */
function server() {
  const test = process.env.GARMIN_URL;
  return test && /^http:\/\/localhost:\d{1,5}$/.test(test) ? test : SERVER;
}

/** Erlaubte Werte, wie in contracts/README.md. */
const LIMITS = {
  sleep_minutes: [1, 1_440],
  hrv_garmin: [1, 500],
  steps: [1, 200_000],
  resting_hr: [20, 200],
} as const;
export type GarminMetric = { day: string; metric: keyof typeof LIMITS; value: number };

/** KEY_REJECTED: Schlüssel abgelaufen, gelöscht oder falsch. RATE_LIMITED: später noch einmal. UNAVAILABLE: Garmin antwortet nicht oder anders als erwartet. */
export type GarminError = "KEY_REJECTED" | "RATE_LIMITED" | "UNAVAILABLE";

/** Die letzten `count` Tage am Ort, heute zuletzt. */
export function garminDays(now: Date, timeZone: string, count: number) {
  // Schwedisch schreibt ein Datum als JJJJ-MM-TT.
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone }).format(now);
  return Array.from({ length: count }, (_, index) => shiftDay(today, index + 1 - count));
}

/**
 * Holt die Werte für `days`, höchstens 28 Tage am Stück mit heute zuletzt. Mehr gibt Garmin bei den Schritten nicht her.
 * Der Ruhepuls kostet eine Abfrage je Tag, deshalb nennt `pulseDays` nur die Tage, für die er gebraucht wird, der wichtigste zuerst.
 * Scheitert etwas, stehen die übrigen Werte trotzdem in `metrics`.
 */
export async function fetchGarmin(key: string, days: string[], pulseDays: string[]): Promise<{ metrics: GarminMetric[]; error: GarminError | null }> {
  const login = await getToken(key);
  if ("error" in login) return { metrics: [], error: login.error };

  const [from, today] = [days[0], days.at(-1)];
  const queries: Query[] = [
    // calendarDate ist der Tag des Aufwachens, sleepTimeSeconds enthält keine Wachzeit (Probe vom 31.12.2026).
    { path: `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${from}&endDate=${today}`, metric: "sleep_minutes", field: "sleepTimeSeconds", rows: (body) => body },
    { path: `/hrv-service/hrv/daily/${from}/${today}`, metric: "hrv_garmin", field: "lastNightAvg", rows: (body) => (body as { hrvSummaries?: unknown } | null)?.hrvSummaries },
    { path: `/usersummary-service/stats/steps/daily/${from}/${today}`, metric: "steps", field: "totalSteps", rows: (body) => body },
    // Die Doku beschreibt calendarDate hier als Objekt, geschickt wird Text. Ohne lesbares Datum zählt der gefragte Tag.
    ...pulseDays.map((day): Query => ({ path: `/wellness-service/wellness/dailyHeartRate?date=${day}`, metric: "resting_hr", field: "restingHeartRate", wanted: [day], rows: (body) => (isObject(body) ? [typeof body.calendarDate === "string" ? body : { ...body, calendarDate: day }] : undefined) })),
  ];

  const metrics: GarminMetric[] = [];
  let error: GarminError | null = null;
  // Nacheinander, um Garmins Grenze für Anfragen zu schonen.
  for (const { path, metric, field, rows, wanted = days } of queries) {
    const answer = await call(path, `Bearer ${login.token}`);
    const list = "error" in answer ? answer.error : readRows(answer.text, rows);
    if (typeof list === "string") {
      error = list;
      // Ein gestörter Dienst hält die anderen nicht auf, beim Ruhepuls wäre der nächste Tag aber derselbe Dienst.
      if (list === "UNAVAILABLE" && metric !== "resting_hr") continue;
      break;
    }
    for (const row of list) {
      if (!isObject(row)) continue;
      const { calendarDate: day, [field]: raw } = row;
      if (typeof day !== "string" || !wanted.includes(day) || typeof raw !== "number") continue;
      // Heute zählt die Uhr noch weiter.
      if (metric === "steps" && day === today) continue;
      const value = metric === "sleep_minutes" ? Math.round(raw / 60) : raw;
      const [min, max] = LIMITS[metric];
      if (value >= min && value <= max) metrics.push({ day, metric, value });
    }
  }
  return { metrics, error };
}

/** Die weiteren Werte aus Aufgabe 2.8, erlaubte Werte und Einheit. Body Battery ist der höchste Stand des Tages, Stress und Blutsauerstoff sind der Schnitt. */
const EXTRAS = {
  body_battery_high: { min: 5, max: 100, unit: "points" },
  stress: { min: 1, max: 100, unit: "points" },
  oxygen_saturation: { min: 50, max: 100, unit: "%" },
  vo2max: { min: 5, max: 100, unit: "ml/kg/min" },
} as const;
export type GarminExtra = { day: string; metric: keyof typeof EXTRAS; value: number; unit: string };

/**
 * Holt die weiteren Werte für `days`, heute zuletzt. Heute selbst fehlt: Schnitt und Höchststand stehen erst fest, wenn der Tag vorbei ist.
 * Die Felder stammen aus Garmins Beschreibung. Den Ruhepuls nehmen wir hier nicht, fehlt er, setzt Garmin den niedrigsten Puls des Tages ein.
 */
export async function fetchGarminExtras(key: string, days: string[]): Promise<{ values: GarminExtra[]; error: GarminError | null }> {
  const login = await getToken(key);
  if ("error" in login) return { values: [], error: login.error };

  const wanted = days.slice(0, -1);
  const [from, to] = [wanted[0], wanted.at(-1)];
  const values: GarminExtra[] = [];
  const add = (day: unknown, metric: GarminExtra["metric"], value: unknown) => {
    const { min, max, unit } = EXTRAS[metric];
    if (typeof day === "string" && wanted.includes(day) && typeof value === "number" && value >= min && value <= max) values.push({ day, metric, value, unit });
  };
  const field = (group: unknown, name: string) => (isObject(group) ? group[name] : undefined);

  const queries: { path: string; rows: Query["rows"]; read: (row: Record<string, unknown>) => void }[] = [
    {
      path: `/usersummary-service/v2/dailysummaries?startDate=${from}&endDate=${to}`,
      rows: (body) => field(body, "data"),
      read: ({ calendarDate: day, source, bodyBattery, stress, pulseOx }) => {
        // Garmin reicht hier auch Tage von Fitbit durch.
        if (typeof source === "string" && source.toLowerCase() !== "garmin") return;
        add(day, "body_battery_high", field(bodyBattery, "maxValue"));
        add(day, "stress", field(stress, "avgLevel"));
        add(day, "oxygen_saturation", field(pulseOx, "avgValue"));
      },
    },
    {
      // „generic“ ist der Wert vom Gehen und Laufen. Der vom Radfahren ist anders gemessen und gehört nicht in dieselbe Linie.
      path: `/metrics-service/metrics/maxmet/daily/${from}/${to}`,
      rows: (body) => body,
      read: ({ generic }) => add(field(generic, "calendarDate"), "vo2max", field(generic, "vo2MaxPreciseValue") ?? field(generic, "vo2MaxValue")),
    },
  ];
  let error: GarminError | null = null;
  for (const { path, rows, read } of queries) {
    const answer = await call(path, `Bearer ${login.token}`);
    const list = "error" in answer ? answer.error : readRows(answer.text, rows);
    if (typeof list === "string") {
      error = list;
      if (list === "UNAVAILABLE") continue;
      break;
    }
    for (const row of list) if (isObject(row)) read(row);
  }
  return { values, error };
}

type Query = { path: string; metric: GarminMetric["metric"]; field: string; /** Nur Werte dieser Tage zählen, sonst alle gefragten. */ wanted?: string[]; rows: (body: unknown) => unknown };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Die Einträge einer Antwort. Ohne Inhalt (204) gibt es keine, eine unbekannte Form ist ein Fehler und kein Tag ohne Werte. */
function readRows(text: string, rows: Query["rows"]): unknown[] | "UNAVAILABLE" {
  if (!text) return [];
  try {
    const list = rows(JSON.parse(text));
    return Array.isArray(list) ? list : "UNAVAILABLE";
  } catch {
    return "UNAVAILABLE";
  }
}

/** Tauscht den Schlüssel gegen ein Token. Es gilt nur für diesen Abruf und wird nie gespeichert. */
async function getToken(key: string): Promise<{ token: string } | { error: GarminError }> {
  const login = await call("/personalapitoken-service/personal-api/personal-api-key/token", `ApiKey ${key}`, "POST");
  if ("error" in login) return login;
  // Garmin schickt das Token als bloßen Text. Eine Seite oder JSON ist keins, sonst sähe eine Störung gleich wie ein abgelehnter Schlüssel aus.
  const token = login.text.trim().replace(/^"(.*)"$/, "$1");
  return /^[^\s"<>{}]+$/.test(token) ? { token } : { error: "UNAVAILABLE" };
}

async function call(path: string, authorization: string, method = "GET"): Promise<{ text: string } | { error: GarminError }> {
  try {
    const response = await fetch(server() + path, { method, headers: { authorization }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (response.status === 401) return { error: "KEY_REJECTED" };
    if (response.status === 429) return { error: "RATE_LIMITED" };
    return response.ok ? { text: await response.text() } : { error: "UNAVAILABLE" };
  } catch {
    // Den Fehler nicht weitergeben, sein Text kann den Schlüssel enthalten.
    return { error: "UNAVAILABLE" };
  }
}
