import { type Period, type View, bounds, parsePeriod } from "../diagramme/zeitraum";
import type { DoneSet, Workout } from "./eingabe";
import { RUN } from "./programme";
import { dayOf } from "./tafel";
import { exerciseOf } from "./uebungen";
import type { Waiting } from "./warteschlange";

/** Eigene Läufe haben eine eigene Seite. Laufen am Ende eines Krafttrainings gehört zum Workout. */
export type Kind = "workouts" | "runs";
/** `known` sagt, für wie viele Trainings Kalorien und Strecke bekannt sind. Fehlende Werte zählen nicht als 0. */
export type Totals = { count: number; seconds: number; sets: number; reps: number; kcal: number; meters: number; known: { kcal: number; meters: number } };
export const spans = ["woche", "monat", "jahr"] as const satisfies View[];
/** Wie parsePeriod(), aber ein einzelner Tag wird zu seiner Woche. */
export function parseSpan(params: Parameters<typeof parsePeriod>[0], today: string): Period {
  const { view, day } = parsePeriod(params, today);
  return { view: view === "tag" ? "woche" : view, day };
}

/** `saved` sind die Kennungen der zuletzt gespeicherten Trainings, siehe `withWaiting`. */
export type Stored = { totals: Totals; saved: string[] };
type Summed = Pick<Workout, "startedAt" | "timeZone" | "program" | "seconds" | "kcal" | "sets" | "distance">;

export const isKind = ({ program }: Pick<Workout, "program">, kind: Kind) => (program === RUN) === (kind === "runs");

/** Aufwärmen, Dehnen und Ausdauer sind keine Kraftsätze. */
const strength = (sets: DoneSet[]) => sets.filter(({ exercise }) => !exerciseOf(exercise)?.group);
/** Links und rechts tragen dieselbe Nummer und sind zusammen ein Satz, wie im Plan. */
export const setCount = (sets: DoneSet[]) => new Set(strength(sets).map(({ exercise, set }) => `${exercise} ${set}`)).size;
export const repCount = (sets: DoneSet[]) => strength(sets).reduce((sum, { reps = 0 }) => sum + reps, 0);

export function totalsOf(workouts: Summed[], period: Period, kind: Kind): Totals {
  const { first, last } = bounds(period);
  const totals: Totals = { count: 0, seconds: 0, sets: 0, reps: 0, kcal: 0, meters: 0, known: { kcal: 0, meters: 0 } };
  for (const workout of workouts) {
    const day = dayOf(workout);
    if (!isKind(workout, kind) || day < first || day > last) continue;
    totals.count += 1;
    totals.seconds += workout.seconds;
    totals.sets += setCount(workout.sets);
    totals.reps += repCount(workout.sets);
    if (workout.kcal !== null) {
      totals.kcal += workout.kcal;
      totals.known.kcal += 1;
    }
    if (workout.distance !== undefined) {
      totals.meters += workout.distance;
      totals.known.meters += 1;
    }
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
  const [a, b] = [totals, more];
  return {
    count: a.count + b.count, seconds: a.seconds + b.seconds, sets: a.sets + b.sets, reps: a.reps + b.reps, kcal: a.kcal + b.kcal, meters: a.meters + b.meters,
    known: { kcal: a.known.kcal + b.known.kcal, meters: a.known.meters + b.known.meters },
  };
}
