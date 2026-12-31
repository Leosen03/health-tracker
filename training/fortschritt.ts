import { localDay } from "../diagramme/zeitraum";
import type { DoneSet, Workout } from "./eingabe";
import { type Top, topOf } from "./rekorde";
import { isWeighted } from "./saetze";
import { oneRep } from "./steigerung";
import { exerciseOf } from "./uebungen";
import { weekdayOf } from "./woche";

/** Eine Übung an einem Tag. `best` ist das geschätzte Maximum, `volume` Gewicht mal Wiederholungen. Unbekanntes ist null, nie 0. */
export type Point = { day: string; weight: number | null; best: number | null; reps: number | null; seconds: number | null; volume: number; /** Kraftsätze. Links und rechts sind zusammen einer. */ sets: number; top: Top | null };
export type Progress = { exercise: string; /** Ältere zuerst. */ points: Point[] };

const most = (values: (number | null | undefined)[]) => values.reduce<number | null>((top, value) => (value == null ? top : top === null ? value : Math.max(top, value)), null);

/** Alle benutzten Übungen mit ihrem Verlauf, die häufigste zuerst. Aufwärmen, Dehnen und Läufe zählen nicht. */
export function progressOf(workouts: Pick<Workout, "startedAt" | "timeZone" | "sets">[]): Progress[] {
  const found = new Map<string, Map<string, (DoneSet & { workout: number })[]>>();
  for (const [workout, { startedAt, timeZone, sets }] of workouts.entries()) {
    const day = localDay(new Date(startedAt), timeZone);
    for (const set of sets) {
      const known = exerciseOf(set.exercise);
      if (!known || known.group) continue;
      const days = found.get(set.exercise) ?? found.set(set.exercise, new Map()).get(set.exercise)!;
      days.set(day, [...(days.get(day) ?? []), { ...set, workout }]);
    }
  }
  return [...found].map(([exercise, days]) => ({
    exercise,
    points: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, sets]): Point => ({
      day,
      weight: most(sets.map(({ weight }) => weight)),
      best: most(sets.map(({ weight, reps }) => (weight ? oneRep(weight, reps ?? 0) : null))),
      reps: most(sets.map(({ reps }) => reps)),
      seconds: most(sets.map(({ seconds }) => seconds)),
      volume: sets.reduce((sum, { weight = 0, reps = 0 }) => sum + weight * reps, 0),
      sets: new Set(sets.map(({ workout, set }) => `${workout} ${set}`)).size,
      top: topOf(exercise, sets),
    })),
  })).sort((a, b) => b.points.length - a.points.length);
}

/** Woran sich Fortschritt bei dieser Übung zeigt. */
export const measureOf = (exercise: string) => (exerciseOf(exercise)?.timed ? "seconds" : isWeighted(exercise) ? "best" : "reps");
export function seriesOf({ exercise, points }: Progress, measure: "best" | "weight" | "reps" | "seconds" = measureOf(exercise)) {
  return points.flatMap((point) => (point[measure] === null ? [] : [{ day: point.day, value: point[measure] }]));
}

export type Trend = { level: "up" | "flat" | "down"; /** Unterschied zwischen Anfang und Ende. */ change: number; /** Derselbe Unterschied als Anteil am Anfang. */ share: number };
const NEEDED = 4;
/** Vergleicht den Schnitt am Anfang mit dem am Ende, je bis zu drei Trainings. Ab zwei Prozent Unterschied ist es ein Trend. */
export function trendOf(values: number[]): Trend | null {
  if (values.length < NEEDED) return null;
  const count = Math.min(Math.floor(values.length / 2), 3);
  const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [start, end] = [mean(values.slice(0, count)), mean(values.slice(-count))];
  const change = end - start;
  return { change, share: start ? change / start : 0, level: Math.abs(change) <= start * 0.02 ? "flat" : change > 0 ? "up" : "down" };
}

export const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
/** Der erste Tag eines Zeitraums, der heute endet. */
export const cutOff = (today: string, days: number) => shift(today, 1 - days);
export const since = (list: Progress[], first: string): Progress[] =>
  list.flatMap(({ exercise, points }) => {
    const kept = points.filter(({ day }) => day >= first);
    return kept.length ? [{ exercise, points: kept }] : [];
  });

export const mondayOf = (day: string) => shift(day, -weekdayOf(day));
/** Bewegtes Gewicht je Woche. Eine Woche ohne Training ist wirklich 0. */
export function volumeOf(list: Progress[], today: string, days: number) {
  const sums = new Map<string, number>();
  for (let week = mondayOf(cutOff(today, days)); week <= today; week = shift(week, 7)) sums.set(week, 0);
  for (const { points } of list) for (const { day, volume } of points) {
    const week = mondayOf(day);
    if (sums.has(week)) sums.set(week, sums.get(week)! + volume);
  }
  return [...sums].map(([week, value]) => ({ week, value }));
}
