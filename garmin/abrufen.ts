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
  const login = await call("/personalapitoken-service/personal-api/personal-api-key/token", `ApiKey ${key}`, "POST");
  if ("error" in login) return { metrics: [], error: login.error };
  // Garmin schickt das Token als bloßen Text. Eine Seite oder JSON ist keins, sonst sähe eine Störung gleich wie ein abgelehnter Schlüssel aus.
  const token = login.text.trim().replace(/^"(.*)"$/, "$1");
  if (!/^[^\s"<>{}]+$/.test(token)) return { metrics: [], error: "UNAVAILABLE" };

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
    const answer = await call(path, `Bearer ${token}`);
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
