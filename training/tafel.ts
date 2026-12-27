import { localDay } from "../diagramme/zeitraum";
import { shiftDay } from "../heute/rechnen";
import type { Workout } from "./eingabe";
import { cutOff, progressOf, since } from "./fortschritt";
import { newItem } from "./plaene";
import { type PlanItem, type Program, daysOf } from "./programme";
import { weekdayOf } from "./woche";

/** Läufe stehen als eigenes Training im Verlauf. */
export const RUN = "lauf";
const RUNNING = "laufen";

export type Counted = Pick<Workout, "startedAt" | "timeZone" | "program" | "sets">;
/** Der Kalendertag am Ort des Trainings. */
export const dayOf = ({ startedAt, timeZone }: Counted) => localDay(new Date(startedAt), timeZone);

/** Die letzten 30 Tage, der älteste zuerst, und ob an jedem trainiert wurde. */
export function monthOf(workouts: Counted[], today: string) {
  const days = new Set(workouts.map(dayOf));
  return Array.from({ length: 30 }, (_, index) => shiftDay(today, index - 29)).map((day) => ({ day, trained: days.has(day) }));
}

/** Trainings und Läufe seit Montag. Ein Lauf im Krafttraining zählt für beides. */
export function weekOf(workouts: Counted[], today: string) {
  const monday = shiftDay(today, -weekdayOf(today));
  const week = workouts.filter((workout) => dayOf(workout) >= monday && dayOf(workout) <= today);
  return { strength: week.filter(({ program }) => program !== RUN).length, runs: week.filter(({ sets }) => sets.some(({ exercise }) => exercise === RUNNING)).length };
}

/** Die häufigsten Übungen der letzten 90 Tage mit ihren letzten sieben Trainings. */
export const favourites = (workouts: Counted[], today: string, most = 4) =>
  since(progressOf(workouts), cutOff(today, 90)).slice(0, most).map(({ exercise, points }) => ({ exercise, points: points.slice(-7) }));

/** Sätze und Wiederholungen, nach denen die Empfehlung rechnet: aus dem gewählten Plan, sonst aus einem anderen. */
export function targetOf(exercise: string, chosen: PlanItem[], list: Program[]): PlanItem {
  const find = (items: PlanItem[]) => items.find((item) => item.exercise === exercise);
  return find(chosen) ?? find(list.flatMap((program) => daysOf(program).flatMap(({ items }) => items))) ?? newItem(exercise);
}
