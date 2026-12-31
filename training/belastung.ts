import { type Values, judge } from "../heute/rechnen";
import type { Workout } from "./eingabe";
import { mondayOf, shift } from "./fortschritt";
import { isKind } from "./summen";

export type Feel = "good" | "normal" | "low";
type Part = { count: number; minutes: number };
/** `band` ist der übliche Bereich in Minuten, `feel` die Erholung. Beides ist `null`, solange zu wenig bekannt ist. */
export type LoadWeek = { week: string; minutes: number; strength: Part; runs: Part; band: { low: number; high: number } | null; feel: Feel | null };

export const WEEKS = 12;
/** Womit eine Woche verglichen wird: bis zu acht Wochen davor, mindestens vier. */
const BEFORE = 8, LEAST = 4;
/** Schmaler wird der übliche Bereich nie, sonst wäre schon ein kurzer Lauf auffällig. */
const NARROW = 20;
/** So viele bewertete Tage braucht die Erholung einer Woche. */
const DAYS = 3;
/** Ab diesem Tag werden Trainings gebraucht, und einen Monat früher die Messwerte. */
export const firstDay = (today: string) => shift(mondayOf(today), -7 * (WEEKS + BEFORE - 1));
export const firstValue = (today: string) => shift(mondayOf(today), -7 * (WEEKS - 1) - 30);

/** Die Erholung einer Woche: überwiegen die guten oder die niedrigen Tage? */
function feelOf(values: Values, week: string, today: string): Feel | null {
  const days = Array.from({ length: 7 }, (_, index) => shift(week, index)).filter((day) => day <= today);
  const marks = days.flatMap((day) => {
    const judged = judge(values, day);
    return judged?.day === day && judged.recovery.state === "rated" ? [{ good: 1, normal: 0, low: -1 }[judged.recovery.level]] : [];
  });
  if (marks.length < DAYS) return null;
  const mean = marks.reduce((sum, mark) => sum + mark, 0) / marks.length;
  return mean > 1 / 3 ? "good" : mean < -1 / 3 ? "low" : "normal";
}

/** Auf ganze Viertelstunden, aufgerundet, damit „bis 0 Min.“ nur dasteht, wenn eine Woche ohne Training üblich ist. Verglichen wird mit denselben Grenzen, die auf der Seite stehen. */
const quarter = (minutes: number) => Math.ceil(minutes / 15) * 15;

/** Trainingszeit je Woche neben der Erholung, ältere zuerst. */
export function loadWeeks(workouts: Pick<Workout, "startedAt" | "timeZone" | "seconds" | "program">[], values: Values, today: string): LoadWeek[] {
  const empty = (): Part => ({ count: 0, minutes: 0 });
  const found = new Map<string, { strength: Part; runs: Part }>();
  for (const workout of workouts) {
    const week = mondayOf(new Date(workout.startedAt).toLocaleDateString("sv-SE", { timeZone: workout.timeZone }));
    if (!found.has(week)) found.set(week, { strength: empty(), runs: empty() });
    const part = found.get(week)![isKind(workout, "runs") ? "runs" : "strength"];
    part.count += 1;
    part.minutes += workout.seconds / 60;
  }
  const first = [...found.keys()].sort()[0];
  const total = (week: string) => { const one = found.get(week); return one ? one.strength.minutes + one.runs.minutes : 0; };
  return Array.from({ length: WEEKS }, (_, index): LoadWeek => {
    const week = shift(mondayOf(today), 7 * (index + 1 - WEEKS));
    // Wochen vor dem allerersten Training sind keine Pause, sondern unbekannt.
    const past = Array.from({ length: BEFORE }, (_, back) => shift(week, -7 * (back + 1))).filter((one) => first && one >= first).map(total);
    const mean = past.reduce((sum, one) => sum + one, 0) / past.length;
    const spread = Math.max(Math.sqrt(past.reduce((sum, one) => sum + (one - mean) ** 2, 0) / (past.length - 1)), NARROW);
    const { strength, runs } = found.get(week) ?? { strength: empty(), runs: empty() };
    return { week, minutes: total(week), strength, runs, band: past.length >= LEAST ? { low: Math.max(quarter(mean - spread), 0), high: quarter(mean + spread) } : null, feel: feelOf(values, week, today) };
  });
}

/** Der Vergleich in Worten. Die laufende Woche kann noch wachsen, deshalb heißt sie nie „weniger“. */
export function compare({ minutes: exact, band }: LoadWeek, running: boolean): { text: string; more: boolean } | null {
  const minutes = Math.round(exact);
  if (!band) return null;
  if (minutes > band.high) return { text: minutes > band.high + (band.high - band.low) / 2 ? "Deutlich mehr als sonst" : "Mehr als sonst", more: true };
  if (minutes < band.low) return { text: running ? "Bisher weniger als in einer üblichen Woche" : "Weniger als sonst", more: false };
  return { text: "Wie sonst", more: false };
}

export function timeText(minutes: number) {
  const whole = Math.round(minutes);
  const [hours, rest] = [Math.floor(whole / 60), whole % 60];
  return [hours && `${hours} Std.`, (rest || !hours) && `${rest} Min.`].filter(Boolean).join(" ");
}
