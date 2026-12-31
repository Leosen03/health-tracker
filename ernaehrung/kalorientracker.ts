import { bounds } from "../diagramme/zeitraum";
import { type DayValue, shiftDay } from "../heute/rechnen";
import type { Meal } from "./mahlzeit";
import { type DayTotal, onDay, sumUp } from "./protokoll";

/** Wie sich das Tagesziel auf die Mahlzeiten verteilt, in Prozent. Nur ein Maßstab für die Ringe. */
const PERCENT: Record<Meal, number> = { breakfast: 30, lunch: 40, dinner: 25, snack: 5 };
export const mealGoal = (kcal: number | null, meal: Meal) => (kcal === null ? null : Math.max(Math.round((kcal * PERCENT[meal]) / 100), 1));

/** Montag bis Sonntag der Woche, in der `day` liegt. */
export function weekOf(day: string) {
  const { first } = bounds({ view: "woche", day });
  return Array.from({ length: 7 }, (_, index) => shiftDay(first, index));
}

/** Kalorien eines Eintrags oder eines Trainings. null heißt unbekannt. */
export type Energy = { occurredAt: string; timeZone: string; kcal: number | null };

/** Summe eines Tages. Mit `count` lässt sich ein leerer Tag von einem ohne Angaben unterscheiden. */
export function kcalOn(list: Energy[], day: string): DayTotal & { count: number } {
  const shown = onDay(list, day);
  return { ...sumUp(shown.map(({ kcal }) => kcal)), count: shown.length };
}

/** Ein Glas in ml. */
export const GLASS = 250;
export const glassesOf = (ml: number, goal: number | null) => ({ full: Math.floor(ml / GLASS), goal: goal === null ? null : Math.ceil(goal / GLASS) });

/**
 * Welcher Eintrag für „Ein Glas weniger“ wegfällt (`rest` null) oder kleiner wird: das letzte einzelne Glas, sonst der letzte größere Eintrag.
 * Kleinere Mengen hat jemand von Hand eingetippt, die ändert nur die Liste.
 */
export function lessWater(entries: { id: string; amount: number }[]): { id: string; rest: number | null } | null {
  const last = entries.findLast(({ amount }) => amount === GLASS) ?? entries.findLast(({ amount }) => amount > GLASS);
  return last ? { id: last.id, rest: last.amount === GLASS ? null : Math.round((last.amount - GLASS) * 10) / 10 } : null;
}

/** Das letzte Gewicht bis zu diesem Tag. */
export const weightOn = (list: DayValue[], day: string) =>
  list.reduce<DayValue | null>((latest, item) => (item.day <= day && (!latest || item.day > latest.day) ? item : latest), null);
