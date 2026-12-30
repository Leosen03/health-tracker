import "server-only";
import { cache } from "react";
import { type Period, localDay } from "../diagramme/zeitraum";
import { type Goals, portion } from "../ernaehrung/protokoll";
import { getGoals, getLog } from "../ernaehrung/protokoll-daten";
import { type DayValue, shiftDay } from "../heute/rechnen";
import { getValues } from "../heute/werte";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import type { Nutrients } from "../ernaehrung/naehrwerte";
import { type Own, readOwn } from "./eigene";
import type { Workout } from "./eingabe";
import { type Progress, progressOf } from "./fortschritt";
import type { Body } from "./kalorien";
import { type Plan, type PlanDay, NAME, parseItem } from "./plaene";
import type { PlanItem } from "./programme";
import { type Kind, type Stored, rangeOf, totalsOf } from "./summen";
import { RUN } from "./tafel";
import type { TrainingGoals } from "./tagesziele";

/** Eine Störung darf das Training nicht aufhalten: Dann fehlt nur dieser Teil. */
async function orNull<Value>(what: string, load: () => Promise<Value>): Promise<Value | null> {
  try {
    return await load();
  } catch (error) {
    console.error(`${what} nicht lesbar:`, (error as { code?: string })?.code ?? "keine Antwort");
    return null;
  }
}

/** Gewicht, Größe und Alter aus dem Gewicht-Tab. Ohne Gewicht oder bei einer Störung `null`: Trainieren geht auch dann. */
export async function getBody(person: string): Promise<Body | null> {
  try {
    const supabase = await getAuthClient();
    const [entries, profiles] = await Promise.all([
      answerInTime(Promise.resolve(supabase.from("weight_entries").select("weight").eq("person_id", person).order("day", { ascending: false }).limit(1))),
      answerInTime(Promise.resolve(supabase.from("weight_profile").select("height,age").eq("person_id", person))),
    ]);
    if (entries.error || profiles.error) throw entries.error ?? profiles.error;
    const [entry, profile] = [entries.data[0] as { weight: number } | undefined, profiles.data[0] as { height: number; age: number } | undefined];
    return entry ? { weight: entry.weight, height: profile?.height ?? null, age: profile?.age ?? null } : null;
  } catch (error) {
    console.error("Körperdaten fürs Training nicht lesbar:", (error as { code?: string })?.code ?? "keine Antwort");
    return null;
  }
}

/** Die letzten 50 Trainings, das neueste zuerst. Bei einer Störung `null`: Trainieren geht auch dann. Je Aufruf der Seite nur einmal. */
export const getWorkouts = cache(async (): Promise<Workout[] | null> => {
  try {
    const supabase = await getAuthClient();
    const { data, error } = await answerInTime(Promise.resolve(
      supabase.from("workouts").select("id, started_at, time_zone, seconds, name, program, goal, kcal, sets").order("started_at", { ascending: false }).limit(50),
    ));
    if (error) throw error;
    return data.map(({ id, started_at, time_zone, seconds, name, program, goal, kcal, sets }) => ({ id, startedAt: new Date(started_at).toISOString(), timeZone: time_zone, seconds, name, program, goal, kcal, sets }));
  } catch (error) {
    console.error("Trainings nicht lesbar:", (error as { code?: string })?.code ?? "keine Antwort");
    return null;
  }
});

/** Mehr Zeilen schickt Supabase nicht auf einmal. */
const PAGE = 1000;
/** Ein Gerät wartet höchstens bei einem Training auf eine verlorene Antwort. 50 reichen also auch für mehrere Geräte. */
const RECENT = 50;
/** Die Summen eines Zeitraums. Gerechnet wird hier aus allen Trainings, aufs Handy gehen nur die Summen. */
export const getTotals = (period: Period, kind: Kind) => orNull("Summen der Trainings", async (): Promise<Stored> => {
  const supabase = await getAuthClient();
  const { from, to } = rangeOf(period);
  type Line = { id: string; started_at: string; time_zone: string; program: string; seconds: number; sets: Workout["sets"]; created_at: string };
  const rows: Line[] = [];
  for (let full = true; full;) {
    const query = supabase.from("workouts").select("id, started_at, time_zone, program, seconds, sets, created_at").gte("started_at", from).lte("started_at", to);
    const { data, error } = await answerInTime(Promise.resolve((kind === "runs" ? query.eq("program", RUN) : query.neq("program", RUN)).order("started_at").order("id").range(rows.length, rows.length + PAGE - 1)));
    if (error) throw error;
    rows.push(...(data as Line[]));
    full = data.length === PAGE;
  }
  return {
    totals: totalsOf(rows.map(({ started_at, time_zone, ...rest }) => ({ startedAt: started_at, timeZone: time_zone, ...rest })), period, kind),
    saved: rows.toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, RECENT).map(({ id }) => id),
  };
});

/** Eigene Pläne, der neueste zuerst. Übungen, die es nicht mehr gibt, fallen weg. */
export const getPlans = () => orNull("Trainingspläne", async (): Promise<Plan[]> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("training_plans").select("id, name, days").order("created_at", { ascending: false }).order("id")));
  if (error) throw error;
  return data.flatMap(({ id, name, days }) => {
    const known = (days as PlanDay[]).map((day) => ({ name: String(day.name).slice(0, NAME), items: (day.items ?? []).map(parseItem).filter((item): item is PlanItem => item !== null) })).filter(({ items }) => items.length);
    return known.length ? [{ id, name, days: known }] : [];
  });
});

/** Eigene Übungen, die neueste zuerst, auch die aus der Liste genommenen. Je Aufruf der Seite nur einmal. */
export const getOwnExercises = cache(() => orNull("Eigene Übungen", async (): Promise<Own[]> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("training_exercises").select("key, name, hidden").order("created_at", { ascending: false }).order("key")));
  if (error) throw error;
  return (data as Own[]).filter(({ key }) => readOwn(key));
}));

export const getTrainingGoals = cache(() => orNull("Trainingsziele", async (): Promise<TrainingGoals | null> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("training_goals").select("goal, steps, runs, run_minutes")));
  if (error) throw error;
  const row = data[0];
  return row ? { goal: row.goal, steps: row.steps, runs: row.runs, runMinutes: row.run_minutes } : null;
}));

/** Ein Jahr und etwas Luft. Mehr als 1000 Trainings liest die Datenbank nicht auf einmal. */
const HISTORY = 372 * 86_400_000;
/** Der Verlauf jeder Übung. Gerechnet wird hier, damit nicht jeder Satz eines Jahres aufs Handy muss. */
export const getProgress = (exercise?: string) => orNull("Verlauf der Übungen", async (): Promise<Progress[]> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(
    supabase.from("workouts").select("started_at, time_zone, sets").gte("started_at", new Date(Date.now() - HISTORY).toISOString()).order("started_at", { ascending: false }).limit(1000),
  ));
  if (error) throw error;
  const all = progressOf(data.map(({ started_at, time_zone, sets }) => ({ startedAt: new Date(started_at).toISOString(), timeZone: time_zone, sets })));
  return exercise ? all.filter((one) => one.exercise === exercise) : all;
});

/** Ziele der Ernährung. `null` heißt Störung, einzelne leere Werte heißen: kein Ziel. */
export const getFoodGoals = () => orNull("Ernährungsziele", getGoals);

/** Das Gewicht der letzten 30 Tage. */
export const getWeights = (person: string) => orNull("Körpergewicht", async (): Promise<DayValue[]> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("weight_entries").select("day, weight").eq("person_id", person).gte("day", shiftDay(localDay(new Date(), "Europe/Berlin"), -30)).order("day")));
  if (error) throw error;
  return data.map(({ day, weight }) => ({ day, value: weight }));
});

export type Eaten = { occurredAt: string; timeZone: string; nutrients: Nutrients };
/** Was die Kacheln neben den Trainings zeigen. Jeder Teil fehlt für sich, wenn er nicht zu laden ist. */
export type Board = { food: Eaten[] | null; foodGoals: Goals | null; steps: DayValue[] | null; weights: DayValue[] | null };
export async function getBoard(person: string): Promise<Board> {
  const today = localDay(new Date(), "Europe/Berlin");
  const [food, foodGoals, steps, weights] = await Promise.all([
    orNull("Tagesprotokoll", async () => (await getLog(today)).filter(({ water }) => !water).map(({ occurredAt, timeZone, nutrients, amount }) => ({ occurredAt, timeZone, nutrients: portion(nutrients, amount) }))),
    getFoodGoals(),
    orNull("Schritte", async () => (await getValues()).steps),
    getWeights(person),
  ]);
  return { food, foodGoals, steps, weights };
}
