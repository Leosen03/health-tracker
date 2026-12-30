import { localTime, toInstant } from "../tagebuch/zeit";

/** Die Mahlzeiten in der Reihenfolge der Seite, mit der Uhrzeit für Nachgetragenes. */
export const MEALS = {
  breakfast: { name: "Frühstück", at: "08:00" },
  lunch: { name: "Mittagessen", at: "12:30" },
  dinner: { name: "Abendessen", at: "19:30" },
  snack: { name: "Snacks", at: "16:00" },
} as const;
export type Meal = keyof typeof MEALS;
export const mealKeys = Object.keys(MEALS) as Meal[];
export const isMeal = (value: unknown): value is Meal => typeof value === "string" && Object.hasOwn(MEALS, value);

/** Wohin eingetragen wird, solange es in der Adresse steht. Ohne `tag` ist es heute. */
export type Place = { tag?: string; meal?: Meal };
export function withPlace(path: string, { tag, meal }: Place) {
  const query = new URLSearchParams({ ...(tag && { tag }), ...(meal && { mahlzeit: meal }) }).toString();
  return query ? `${path}?${query}` : path;
}

/** Bis wann welche Mahlzeit gilt. Der Nachmittag ist ein Snack. */
const UNTIL: [string, Meal][] = [["11:00", "breakfast"], ["15:00", "lunch"], ["18:00", "snack"], ["24:00", "dinner"]];

/** Die einzige Stelle, die eine Uhrzeit einer Mahlzeit zuordnet. `local` ist die Zeit am Ort, wie „2026-01-15T08:30“. */
export const mealAt = (local: string) => UNTIL.find(([until]) => local.slice(11, 16) < until)![1];

type Timed = { occurredAt: string; timeZone: string; meal: Meal | null };

/** Die gespeicherte Mahlzeit. Einträge ohne Angabe, etwa von früher, ordnet die Uhrzeit an ihrem Ort zu. */
export const mealOf = ({ occurredAt, timeZone, meal }: Timed) => meal ?? mealAt(localTime(new Date(occurredAt), timeZone));

/** Jeder Eintrag steht in genau einer Mahlzeit. Wasser gehört zu keiner. */
export function byMeal<T extends Timed & { water: boolean }>(entries: T[]): Record<Meal, T[]> {
  const parts: Record<Meal, T[]> = { breakfast: [], lunch: [], dinner: [], snack: [] };
  for (const entry of entries) if (!entry.water) parts[mealOf(entry)].push(entry);
  return parts;
}

/** Passt die Mahlzeit an `day` gerade zur Uhrzeit, gilt jetzt, sonst ihre feste Uhrzeit. Ein Snack passt immer. */
export function toInstantOf(meal: Meal, day: string, timeZone: string, now: Date) {
  const local = localTime(now, timeZone);
  const fits = local.slice(0, 10) === day && (meal === "snack" || mealAt(local) === meal);
  return (fits ? now : toInstant(`${day}T${MEALS[meal].at}`, timeZone)!).toISOString();
}
