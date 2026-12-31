/** Einen neuen anzulegen dauert viel länger als ihn zu benutzen, und das Tagebuch rechnet bei jedem Tippen Hunderte Zeiten um. */
const formats = new Map<string, Intl.DateTimeFormat>();

/** Uhrzeit an einem Ort als „2026-01-15T08:05“, so wie das Eingabefeld sie braucht. */
export function localTime(instant: Date, timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    // Auf dem Server käme sonst mit jeder Schreibweise einer Zeitzone einer dazu, ohne Ende.
    if (formats.size >= 100) formats.clear();
    format = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone });
    formats.set(timeZone, format);
  }
  return format.format(instant).replace(" ", "T");
}

/**
 * Umkehrung von localTime(). In der doppelten Stunde im Herbst gilt die erste, in der fehlenden Stunde im
 * Frühjahr geht es eine Stunde später weiter. Kein gültiges Datum ergibt null.
 */
export function toInstant(local: string, timeZone: string) {
  const day = 24 * 60 * 60 * 1000;
  const asUtc = Date.parse(`${local}Z`);
  if (Number.isNaN(asUtc) || new Date(asUtc).toISOString().slice(0, 16) !== local) return null;
  // Abstand zu UTC am Tag davor und danach. Nur um eine Umstellung herum unterscheiden sie sich.
  const candidates = [-day, day].map((shift) => {
    const nearby = asUtc + shift;
    return new Date(asUtc - (Date.parse(`${localTime(new Date(nearby), timeZone)}Z`) - nearby));
  });
  return candidates.find((candidate) => localTime(candidate, timeZone) === local) ?? candidates[0]!;
}

/** Ein Kalendertag, den es gibt und den die Datenbank annimmt. Vor 2000 nimmt sie nichts an. */
export const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "2000-01-02" && toInstant(`${value}T12:00`, "UTC") !== null;

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64 || !/^[A-Za-z]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
