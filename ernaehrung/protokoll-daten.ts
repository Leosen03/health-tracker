import "server-only";
import { localDay } from "../diagramme/zeitraum";
import { type DayValue, shiftDay } from "../heute/rechnen";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { toInstant } from "../tagebuch/zeit";
import { nutrientFields } from "./eigene";
import type { Energy } from "./kalorientracker";
import { type Meal, type Place, isMeal, toInstantOf } from "./mahlzeit";
import type { Nutrients } from "./naehrwerte";
import type { Goals } from "./protokoll";

/**
 * Ein Eintrag im Tagesprotokoll. Nährwerte je 100 von `unit`, null heißt unbekannt.
 * Ohne `meal` ordnet mealOf() die Uhrzeit zu. Zeilen mit derselben `recipeLog` wurden zusammen als Rezept `recipe` eingetragen, sonst sind beide null.
 */
export type LogEntry = {
  id: string; occurredAt: string; timeZone: string; name: string; amount: number; unit: "g" | "ml"; water: boolean; nutrients: Nutrients;
  meal: Meal | null; recipe: string | null; recipeLog: string | null;
};

export type RecentRecipe = { name: string; occurredAt: string };

const COLUMNS = "id, occurred_at, time_zone, name, amount, unit, water, meal, recipe, recipe_log, kcal, fat, saturated_fat, carbohydrates, sugars, fiber, protein, salt";
const GOALS = "kcal, protein, fat, carbohydrates, water";

// Die Spalten stehen in COLUMNS als Text, deshalb kennt TypeScript ihre Typen hier nicht.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toEntry(row: any): LogEntry {
  const nutrients = {} as Nutrients;
  for (const { key, column } of nutrientFields) nutrients[key] = row[column];
  return {
    id: row.id, occurredAt: row.occurred_at, timeZone: row.time_zone, name: row.name, amount: row.amount, unit: row.unit, water: row.water, nutrients,
    meal: row.meal, recipe: row.recipe, recipeLog: row.recipe_log,
  };
}

/** Ein Tag wie „2026-01-15“, den es im Kalender gibt. */
export const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && shiftDay(value, 0) === value;

/** Tag und Mahlzeit aus der Adresse, Unsinniges fällt weg. Morgen darf der Tag sein, denn anderswo ist schon morgen. */
export function checkPlace(tag: unknown, meal: unknown): Place {
  const latest = shiftDay(localDay(new Date(), "Europe/Berlin"), 1);
  return { tag: isDay(tag) && tag <= latest && tag >= "2000-01-02" ? tag : undefined, meal: isMeal(meal) ? meal : undefined };
}

/** Mit Mahlzeit gilt deren Uhrzeit, siehe toInstantOf(). Ohne: Für heute gilt jetzt. Für frühere Tage 12 Uhr am Ort der Person: So bleibt der Eintrag auch bei einer Zeitumstellung am richtigen Tag. */
export function when(day: unknown, timeZone: string, meal?: unknown): string | { error: string } {
  const now = new Date();
  const today = localDay(now, timeZone);
  if (meal !== undefined && !isMeal(meal)) return { error: "Lade die Seite neu und versuch es noch einmal." };
  if (day === undefined || day === today) return meal ? toInstantOf(meal, today, timeZone, now) : now.toISOString();
  if (!isDay(day) || day < "2000-01-02") return { error: "Lade die Seite neu und versuch es noch einmal." };
  if (day > today) return { error: "Dieser Tag hat noch nicht begonnen." };
  return meal ? toInstantOf(meal, day, timeZone, now) : toInstant(`${day}T12:00`, timeZone)!.toISOString();
}

/**
 * Einträge vom Vortag bis zum Folgetag von `day`, ältere zuerst. Welcher Tag gilt, entscheidet erst der Browser mit onDay():
 * Er kennt die Zeitzone, und jeder Eintrag zählt zum Tag an seinem Ort, bis zu 14 Stunden neben UTC.
 */
export async function getLog(day: string): Promise<LogEntry[]> {
  const supabase = await getAuthClient();
  const query = supabase.from("food_log").select(COLUMNS)
    .gte("occurred_at", `${shiftDay(day, -2)}T00:00:00Z`).lte("occurred_at", `${shiftDay(day, 3)}T00:00:00Z`)
    .order("occurred_at").order("created_at").order("id");
  const { data, error } = await answerInTime(Promise.resolve(query));
  if (error) throw new Error(`Tagesprotokoll nicht lesbar: ${error.code}`);
  return data.map(toEntry);
}

/** So viele Zeilen gibt Supabase höchstens auf einmal zurück. */
const PAGE = 1000;

/** Kalorien aller Einträge vom ersten bis zum letzten Tag, für die Ringe der Woche. Die Ränder sind weiter gefasst, wie bei getLog(). */
export async function getEaten(first: string, last: string): Promise<Energy[]> {
  const supabase = await getAuthClient();
  const rows: Energy[] = [];
  for (;;) {
    const query = supabase.from("food_log").select("id, occurred_at, time_zone, amount, kcal").eq("water", false)
      .gte("occurred_at", `${shiftDay(first, -1)}T00:00:00Z`).lte("occurred_at", `${shiftDay(last, 2)}T00:00:00Z`)
      .order("occurred_at").order("id").range(rows.length, rows.length + PAGE - 1);
    const { data, error } = await answerInTime(Promise.resolve(query));
    if (error) throw new Error(`Woche nicht lesbar: ${error.code}`);
    rows.push(...data.map(({ occurred_at, time_zone, amount, kcal }) => ({ occurredAt: occurred_at, timeZone: time_zone, kcal: kcal === null ? null : (kcal * amount) / 100 })));
    if (data.length < PAGE) return rows;
  }
}

/** Gewicht und Aktivität stehen nur daneben. Eine Störung dort darf das Eintragen nicht aufhalten, dann ist der Teil null. */
async function orNull<Value>(what: string, load: () => Promise<Value>): Promise<Value | null> {
  try {
    return await load();
  } catch (error) {
    console.error(`${what} nicht lesbar:`, (error as { code?: string })?.code ?? "keine Antwort");
    return null;
  }
}

/** Die letzten Gewichte bis zum Folgetag von `day`. Drei genügen: Im Browser kann es schon morgen oder noch gestern sein. */
export const getLatestWeights = (person: string, day: string) => orNull("Körpergewicht", async (): Promise<DayValue[]> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("weight_entries").select("day, weight").eq("person_id", person).lte("day", shiftDay(day, 1)).order("day", { ascending: false }).limit(3)));
  if (error) throw error;
  return data.map(({ day, weight }) => ({ day, value: weight }));
});

/** Verbrannte Kalorien der Trainings rund um `day`, geschätzt. Welche zum Tag gehören, entscheidet der Browser mit onDay(). */
export const getBurned = (day: string) => orNull("Trainings", async (): Promise<Energy[]> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("workouts").select("started_at, time_zone, kcal")
    .gte("started_at", `${shiftDay(day, -2)}T00:00:00Z`).lte("started_at", `${shiftDay(day, 3)}T00:00:00Z`)));
  if (error) throw error;
  return data.map(({ started_at, time_zone, kcal }) => ({ occurredAt: started_at, timeZone: time_zone, kcal }));
});

/** Ein eigener Eintrag, um ihn noch einmal einzutragen. Fremde findet die Abfrage nicht. */
export async function getLogged(id: string): Promise<LogEntry | undefined> {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("food_log").select(COLUMNS).eq("id", id).eq("water", false)));
  if (error) throw new Error(`Eintrag nicht lesbar: ${error.code}`);
  return data[0] && toEntry(data[0]);
}

/** Zuletzt Gegessenes, jedes Lebensmittel nur einmal und mit der letzten Menge. Ohne die Zutaten von Rezepten: Ein einziges Gericht füllte sonst die ganze Liste. */
export async function getRecent(): Promise<LogEntry[]> {
  const supabase = await getAuthClient();
  const query = supabase.from("food_log").select(COLUMNS).eq("water", false).is("recipe_log", null).order("occurred_at", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  const { data, error } = await answerInTime(Promise.resolve(query));
  if (error) throw new Error(`Tagesprotokoll nicht lesbar: ${error.code}`);
  const latest = new Map<string, LogEntry>();
  for (const entry of data.map(toEntry)) {
    const key = `${entry.unit} ${entry.name}`;
    if (!latest.has(key)) latest.set(key, entry);
  }
  return [...latest.values()].slice(0, 8);
}

/** Zuletzt gegessene Rezepte, jedes nur einmal. Gespeichert ist nur der Name, und jede Zutat ist eine eigene Zeile: 200 Zeilen sind mindestens fünf Gerichte. */
export async function getRecentRecipes(): Promise<RecentRecipe[]> {
  const supabase = await getAuthClient();
  const query = supabase.from("food_log").select("recipe, occurred_at").not("recipe_log", "is", null).order("occurred_at", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  const { data, error } = await answerInTime(Promise.resolve(query));
  if (error) throw new Error(`Tagesprotokoll nicht lesbar: ${error.code}`);
  const latest = new Map<string, RecentRecipe>();
  for (const { recipe, occurred_at } of data) if (!latest.has(recipe)) latest.set(recipe, { name: recipe, occurredAt: occurred_at });
  return [...latest.values()];
}

/** Ohne gespeicherte Zeile gibt es kein Ziel. */
export async function getGoals(): Promise<Goals> {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("nutrition_goals").select(GOALS)));
  if (error) throw new Error(`Ziele nicht lesbar: ${error.code}`);
  return data[0] ?? { kcal: null, protein: null, fat: null, carbohydrates: null, water: null };
}
