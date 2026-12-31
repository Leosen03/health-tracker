import { shiftDay } from "../heute/rechnen";
import type { Workout } from "./eingabe";
import { planLoad } from "./last";
import { newItem } from "./plaene";
import { type Program, RUN } from "./programme";
import { dayOf } from "./tafel";
import { exerciseOf } from "./uebungen";
import type { Waiting } from "./warteschlange";
import { rotationOf, weekPlan, weekdayOf, weekdays } from "./woche";

/** Alles Geschaffte: was noch auf dem Gerät wartet und was gespeichert ist, jedes nur einmal. */
export function doneOf(waiting: Waiting[], workouts: Workout[] | null) {
  const own = waiting.filter(({ refused }) => !refused).map(({ workout }) => workout);
  return [...own, ...(workouts ?? []).filter(({ id }) => !own.some((other) => other.id === id))];
}

export type WeekDay = { weekday: number; trained: boolean; planned: boolean; state: "past" | "now" | "later" };
export type Next = { day: number; /** „morgen“ oder „am Freitag“. */ when: string };
export type TodayTraining = { week: WeekDay[]; next: Next } & (
  | { kind: "done"; workouts: Workout[] }
  | { kind: "planned"; day: number }
  | { kind: "rest" }
);

/** Was heute im Training ansteht. Ein Lauf allein ersetzt das geplante Training nicht. */
export function trainingToday(workouts: Workout[], days: number[], program: Program, today: string): TodayTraining {
  const now = weekdayOf(today), monday = shiftDay(today, -now);
  const slots = weekPlan(days, today, rotationOf(days, program));
  const trained = new Set(workouts.map(dayOf));
  const week = weekdays.map((_, weekday): WeekDay => ({
    weekday, trained: trained.has(shiftDay(monday, weekday)), planned: slots.some((slot) => slot.weekday === weekday), state: weekday < now ? "past" : weekday > now ? "later" : "now",
  }));
  // Ist diese Woche nichts mehr dran, zählt die nächste. Dort steht oft ein anderer Teil des Plans vorn.
  const slot = slots.find(({ weekday }) => weekday > now) ?? weekPlan(days, shiftDay(monday, 7), rotationOf(days, program))[0]!;
  const next = { day: slot.day, when: (slot.weekday + 7 - now) % 7 === 1 ? "morgen" : `am ${weekdays[slot.weekday]}` };
  const done = workouts.filter((workout) => dayOf(workout) === today && workout.program !== RUN);
  const planned = slots.find(({ weekday }) => weekday === now);
  if (done.length) return { kind: "done", workouts: done, week, next };
  return planned ? { kind: "planned", day: planned.day, week, next } : { kind: "rest", week, next };
}

/** Steht beim nächsten Training: „Heute dran“, „Morgen dran“ oder „Am Freitag dran“. Bei den anderen steht nichts. */
export function hintFor(found: TodayTraining, day: number) {
  if (found.kind === "planned") return found.day === day ? "Heute dran" : undefined;
  return found.next.day === day ? `${found.next.when[0]!.toUpperCase()}${found.next.when.slice(1)} dran` : undefined;
}

/** Welche Muskeln geschaffte Trainings gefordert haben. */
export const doneLoad = (workouts: Workout[]) =>
  planLoad([...Map.groupBy(workouts.flatMap(({ sets }) => sets.filter(({ exercise }) => exerciseOf(exercise))), ({ exercise }) => exercise)].map(([exercise, sets]) => ({ ...newItem(exercise), sets: sets.length })));
