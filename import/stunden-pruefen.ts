import { healthMetrics } from "../empfang/messwerte";
import { type HealthDay, type Hour, wholeDay } from "./stunden";

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Prüft einen Tag aus dem Browser. `null`, wenn etwas nicht stimmen kann. */
export function parseHealthDay(input: unknown, today: string): HealthDay | null {
  if (typeof input !== "object" || input === null) return null;
  const { metric, day, hours } = input as Record<string, unknown>;
  const rule = healthMetrics.find((one) => one.metric === metric);
  if (!rule || typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || day < "2000-01-01" || day > today) return null;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  if (!Array.isArray(hours) || !hours.length || hours.length > 24) return null;
  const seen = new Set<number>();
  for (const row of hours as unknown[]) {
    if (!Array.isArray(row) || row.length !== 5 || !row.every(isNumber)) return null;
    const [hour, samples, total, minimum, maximum] = row as Hour;
    if (!Number.isInteger(hour) || hour < 0 || hour > 24 || seen.has(hour) || !Number.isInteger(samples) || samples < 1 || samples > 1_000_000) return null;
    // Der ganze Tag steht allein, sonst zählte er doppelt.
    if (hour === 24 && hours.length > 1) return null;
    seen.add(hour);
    if (minimum <= 0 || minimum > maximum || maximum > rule.max) return null;
    // Beim Runden auf drei Stellen kann die Summe um ein Tausendstel je Messung danebenliegen.
    const slack = 0.001 * samples + 0.001;
    if (!rule.sum && (minimum < rule.min || total < minimum * samples - slack || total > maximum * samples + slack)) return null;
    if (rule.sum && total < maximum - slack) return null;
  }
  if (rule.sum && wholeDay(hours as Hour[])[2] > rule.max) return null;
  return { metric: rule.metric, day, hours: hours as Hour[] };
}
