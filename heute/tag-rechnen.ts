/** Rechnet für „Dein Tag“: der Ring mit 24 Stunden und die Kacheln. Es wird nichts geschätzt und nichts bewertet. */
import { healthMetrics } from "../empfang/messwerte";
import { middleHalf } from "../schlaf/rechnen";
import { NEEDED, shiftDay } from "./rechnen";

/** Eine Zeile aus `health_values`. Stunde 24 ist der ganze Tag. */
export type StoredHour = { metric: string; day: string; hour: number; source: string; total: number; minimum: number; average: number; maximum: number };

/** So viele Tage davor zeigt eine Kachel. Drei Quellen mit elf Messwerten passen damit in eine Antwort von Supabase (1000 Zeilen). */
export const HISTORY = 28;
/** Von Hand geht vor Uhr, wie bei den Tageswerten. Quellen werden nie gemischt. */
const SOURCES = ["manual", "apple", "garmin"];

/** Je Messwert und Tag nur eine Quelle, sonst stünden zwei Uhren durcheinander. */
export function onePerDay(rows: StoredHour[]): StoredHour[] {
  return [...Map.groupBy(rows, ({ metric, day }) => `${metric} ${day}`).values()].flatMap((list) => {
    const source = SOURCES.find((name) => list.some((row) => row.source === name));
    return list.filter((row) => row.source === source);
  });
}

export type DialHour = { hour: number; pulse: { low: number; high: number; /** Fehlt, wenn es nur den ganzen Tag gibt. */ average: number | null } | null; kcal: number | null; km: number | null };

/** Alle 24 Stunden, auch die ohne Wert. */
export function dialOf(rows: StoredHour[]): DialHour[] {
  const at = (metric: string, hour: number) => rows.find((row) => row.metric === metric && row.hour === hour);
  return Array.from({ length: 24 }, (_, hour) => {
    const pulse = at("heart_rate", hour);
    return { hour, pulse: pulse ? { low: pulse.minimum, high: pulse.maximum, average: pulse.average } : null, kcal: at("active_kcal", hour)?.total ?? null, km: at("distance_km", hour)?.total ?? null };
  });
}

/** Die Skala des Pulses in vollen Zwanzigern. Sie beginnt unter dem tiefsten Wert, sonst wäre dessen Balken nicht zu sehen. */
export function scaleOf(hours: DialHour[]): [low: number, high: number] {
  const pulses = hours.flatMap(({ pulse }) => pulse ?? []);
  const low = Math.floor((Math.min(...pulses.map((one) => one.low)) - 1) / 20) * 20;
  return [low, Math.max(Math.ceil(Math.max(...pulses.map((one) => one.high)) / 20) * 20, low + 60)];
}

/** Welche Stunde unter dem Finger liegt. `x` und `y` zählen von der Mitte aus, Mitternacht ist oben. */
export const hourAt = (x: number, y: number) => Math.floor(((Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1) * 24) % 24;

export type Tile = {
  metric: string;
  value: number | null;
  /** Der letzte Tag mit Wert, wenn dieser keinen hat. */
  last: { day: string; value: number } | null;
  /** Die Tage davor und zuletzt der Tag selbst. */
  history: (number | null)[];
  /** Dazwischen liegt die mittlere Hälfte der Tage davor. Erst ab 14 Tagen. */
  usual: [low: number, high: number] | null;
  /** So viele Tage fehlen noch bis dahin. */
  missing: number;
  sum: boolean;
};

/**
 * Der Schnitt des Pulses je Tag, jede gemessene Stunde zählt gleich viel. Beim Training misst die Uhr viel öfter:
 * Der Schnitt aller Messungen läge nach einer Stunde Sport leicht bei 126 statt bei 68.
 */
export function pulseByDay(hours: StoredHour[]): Map<string, number> {
  const beats = hours.filter(({ metric, hour }) => metric === "heart_rate" && hour < 24);
  return new Map([...Map.groupBy(beats, ({ day }) => day)].map(([day, list]) => [day, list.reduce((sum, { average }) => sum + average, 0) / list.length]));
}

/** Eine Kachel je Messwert, zu dem es in dieser Zeit etwas gibt. `pulse` kommt aus pulseByDay(). */
export function tilesOf(rows: StoredHour[], pulse: Map<string, number>, day: string): Tile[] {
  return healthMetrics.flatMap(({ metric, sum }) => {
    const values = metric === "heart_rate" ? pulse : new Map(rows.filter((row) => row.metric === metric && row.hour === 24).map((row) => [row.day, sum ? row.total : row.average]));
    if (!values.size) return [];
    const history = Array.from({ length: HISTORY + 1 }, (_, index) => values.get(shiftDay(day, index - HISTORY)) ?? null);
    const value = history.at(-1)!;
    const before = history.slice(0, -1).filter((one) => one !== null);
    const last = history.findLastIndex((one) => one !== null);
    return { metric, value, last: value === null && last >= 0 ? { day: shiftDay(day, last - HISTORY), value: history[last]! } : null, history, usual: before.length >= NEEDED ? middleHalf(before) : null, missing: Math.max(NEEDED - before.length, 0), sum };
  });
}
