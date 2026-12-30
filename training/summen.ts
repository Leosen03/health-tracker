import { type Period, bounds } from "../diagramme/zeitraum";
import type { DoneSet, Workout } from "./eingabe";
import { RUN, dayOf } from "./tafel";
import { exerciseOf } from "./uebungen";
import type { Waiting } from "./warteschlange";

/** Eigene Läufe haben eine eigene Seite. Laufen am Ende eines Krafttrainings gehört zum Workout. */
export type Kind = "workouts" | "runs";
export type Totals = { count: number; seconds: number; sets: number; reps: number };
/** `saved` sind die Kennungen der zuletzt gespeicherten Trainings, siehe `withWaiting`. */
export type Stored = { totals: Totals; saved: string[] };
type Summed = Pick<Workout, "startedAt" | "timeZone" | "program" | "seconds" | "sets">;

export const isKind = ({ program }: Pick<Workout, "program">, kind: Kind) => (program === RUN) === (kind === "runs");

/** Aufwärmen, Dehnen und Ausdauer sind keine Kraftsätze. */
const strength = (sets: DoneSet[]) => sets.filter(({ exercise }) => !exerciseOf(exercise)?.group);
/** Links und rechts tragen dieselbe Nummer und sind zusammen ein Satz, wie im Plan. */
export const setCount = (sets: DoneSet[]) => new Set(strength(sets).map(({ exercise, set }) => `${exercise} ${set}`)).size;
export const repCount = (sets: DoneSet[]) => strength(sets).reduce((sum, { reps = 0 }) => sum + reps, 0);

export function totalsOf(workouts: Summed[], period: Period, kind: Kind): Totals {
  const { first, last } = bounds(period);
  const totals = { count: 0, seconds: 0, sets: 0, reps: 0 };
  for (const workout of workouts) {
    const day = dayOf(workout);
    if (!isKind(workout, kind) || day < first || day > last) continue;
    totals.count += 1;
    totals.seconds += workout.seconds;
    totals.sets += setCount(workout.sets);
    totals.reps += repCount(workout.sets);
  }
  return totals;
}

/** Diese Zeitspanne umfasst den Zeitraum in jeder Zeitzone, von UTC+14 bis UTC−12. Was zu viel ist, lässt `totalsOf` weg. */
export function rangeOf(period: Period) {
  const { first, last } = bounds(period);
  const hours = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 3_600_000).toISOString();
  return { from: hours(first, -14), to: hours(last, 36) };
}

/**
 * Zählt mit, was noch auf dem Gerät wartet. Ging nur die Antwort des Servers verloren, ist ein Training schon gespeichert und wartet trotzdem.
 * Dann steht es unter den zuletzt gespeicherten und zählt nicht noch einmal.
 */
export function withWaiting({ totals, saved }: Stored, waiting: Waiting[], period: Period, kind: Kind): Totals {
  const more = totalsOf(waiting.filter(({ refused, workout }) => !refused && !saved.includes(workout.id)).map(({ workout }) => workout), period, kind);
  return { count: totals.count + more.count, seconds: totals.seconds + more.seconds, sets: totals.sets + more.sets, reps: totals.reps + more.reps };
}
