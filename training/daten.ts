import "server-only";
import { cache } from "react";
import { type Period, localDay } from "../diagramme/zeitraum";
import { getGoals } from "../ernaehrung/protokoll-daten";
import { type DayValue, shiftDay } from "../heute/rechnen";
import { getValues, getValuesSince } from "../heute/werte";
import type { RoutePoint } from "../import/strecken";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { isId } from "../tagebuch/eintrag";
import { type Own, readOwn } from "./eigene";
import type { Workout } from "./eingabe";
import { type LoadWeek, firstDay, firstValue, loadWeeks } from "./belastung";
import { type Progress, cutOff, progressOf, shift, since } from "./fortschritt";
import type { Body } from "./kalorien";
import { lineOf } from "./linie";
import { type Plan, type PlanDay, NAME, parseItem } from "./plaene";
import { type PlanItem, RUN } from "./programme";
import type { Pulse } from "./puls";
import { type RecordOf, recordsOf } from "./rekorde";
import type { Drawn } from "./strecke";
import { type Kind, type Stored, rangeOf, totalsOf } from "./summen";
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

type Row = Omit<Workout, "startedAt" | "timeZone" | "distance"> & { started_at: string; time_zone: string; distance_m: number | null };
const toWorkout = ({ id, started_at, time_zone, seconds, name, program, goal, kcal, sets, distance_m }: Row): Workout =>
  ({ id, startedAt: new Date(started_at).toISOString(), timeZone: time_zone, seconds, name, program, goal, kcal, sets, ...(distance_m !== null && { distance: distance_m }) });
const COLUMNS = "id, started_at, time_zone, seconds, name, program, goal, kcal, sets, distance_m";
/** Die letzten 50 Trainings, das neueste zuerst, auf Wunsch nur Läufe oder nur der Rest und nur ältere als `before`. Bei einer Störung `null`: Trainieren geht auch dann. Je Aufruf der Seite nur einmal. */
export const getWorkouts = cache(async (kind?: Kind, before?: string): Promise<Workout[] | null> => {
  try {
    const supabase = await getAuthClient();
    const every = supabase.from("workouts").select(COLUMNS);
    const query = before ? every.lte("started_at", new Date(Date.parse(before) - 1).toISOString()) : every;
    const { data, error } = await answerInTime(Promise.resolve(
      (kind === "runs" ? query.eq("program", RUN) : kind === "workouts" ? query.neq("program", RUN) : query).order("started_at", { ascending: false }).limit(50),
    ));
    if (error) throw error;
    return (data as Row[]).map(toWorkout);
  } catch (error) {
    console.error("Trainings nicht lesbar:", (error as { code?: string })?.code ?? "keine Antwort");
    return null;
  }
});

/** So viele Strecken zeigt die Übersicht: eine groß, der Rest darunter. */
const SHOWN = 5;
/** Die neuesten Strecken, schon als Linie. Aufs Handy gehen so keine einzelnen Punkte. Bei einer Störung fehlen nur sie. */
export const getRoutes = async (runs: Workout[] | null): Promise<Drawn[]> => (runs?.length && await orNull("Laufstrecken", async (): Promise<Drawn[]> => {
  const supabase = await getAuthClient();
  const have = await answerInTime(Promise.resolve(supabase.from("workout_routes").select("workout_id").in("workout_id", runs.map(({ id }) => id))));
  if (have.error) throw have.error;
  const known = new Set(have.data.map(({ workout_id }) => workout_id));
  const newest = runs.filter(({ id }) => known.has(id)).slice(0, SHOWN);
  if (!newest.length) return [];
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("workout_routes").select("workout_id, points").in("workout_id", newest.map(({ id }) => id))));
  if (error) throw error;
  return newest.flatMap(({ id, startedAt, timeZone }, index) => {
    const points = data.find(({ workout_id }) => workout_id === id)?.points as RoutePoint[] | undefined;
    if (!points) return [];
    const [, , meters, seconds] = points.at(-1)!;
    return [{ id, startedAt, timeZone, meters, seconds, line: index ? lineOf(points, 165, 128, 22) : lineOf(points, 313, 200, 20) }];
  });
})) || [];

/** Die Strecke eines Laufs. `undefined` heißt: Er hat keine, oder sie lässt sich gerade nicht laden. */
export async function getRoute(id: string): Promise<{ climb: number | null; points: RoutePoint[] } | undefined> {
  const found = await orNull("Laufstrecke", async () => {
    const supabase = await getAuthClient();
    const { data, error } = await answerInTime(Promise.resolve(supabase.from("workout_routes").select("climb, points").eq("workout_id", id)));
    if (error) throw error;
    return data as { climb: number | null; points: RoutePoint[] }[];
  });
  return found?.[0];
}

/** Puls eines Trainings, dazu der höchste der 90 Tage bis dahin. `undefined` heißt: gerade nicht zu laden. */
export async function getPulse({ id, startedAt }: Workout): Promise<{ pulse?: Pulse & { kcal: number | null }; /** 0, wenn in der Zeit nichts gemessen wurde. */ top: number } | undefined> {
  return (await orNull("Puls", async () => {
    const supabase = await getAuthClient();
    const day = (ago: number) => new Date(Date.parse(startedAt) - ago * 86_400_000).toISOString().slice(0, 10);
    const [pulse, top] = await Promise.all([
      answerInTime(Promise.resolve(supabase.from("workout_pulse").select("highest, points, kcal").eq("workout_id", id))),
      answerInTime(Promise.resolve(supabase.from("health_values").select("maximum").eq("metric", "heart_rate").eq("hour", 24).gte("day", day(90)).lte("day", day(-1)).order("maximum", { ascending: false }).limit(1))),
    ]);
    if (pulse.error) throw pulse.error;
    if (top.error) throw top.error;
    return { pulse: pulse.data[0] as (Pulse & { kcal: number | null }) | undefined, top: Math.round(top.data[0]?.maximum ?? 0) };
  })) ?? undefined;
}

/** Ein einzelnes Training, egal wie alt. Eine leere Liste heißt: Das gibt es nicht, oder es gehört jemand anderem. */
export const getWorkout = (id: string) => orNull("Training", async (): Promise<Workout[]> => {
  if (!isId(id)) return [];
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("workouts").select(COLUMNS).eq("id", id)));
  if (error) throw error;
  return (data as Row[]).map(toWorkout);
});

/** Mehr Zeilen schickt Supabase nicht auf einmal. */
const PAGE = 1000;
/** Ein Gerät wartet höchstens bei einem Training auf eine verlorene Antwort. 50 reichen also auch für mehrere Geräte. */
const RECENT = 50;
/** Die Summen eines Zeitraums. Gerechnet wird hier aus allen Trainings, aufs Handy gehen nur die Summen. */
export const getTotals = (period: Period, kind: Kind) => orNull("Summen der Trainings", async (): Promise<Stored> => {
  const supabase = await getAuthClient();
  const { from, to } = rangeOf(period);
  type Line = Pick<Row, "id" | "started_at" | "time_zone" | "program" | "seconds" | "kcal" | "sets" | "distance_m"> & { created_at: string };
  const rows: Line[] = [];
  for (let full = true; full;) {
    const query = supabase.from("workouts").select("id, started_at, time_zone, program, seconds, kcal, sets, distance_m, created_at").gte("started_at", from).lte("started_at", to);
    const { data, error } = await answerInTime(Promise.resolve((kind === "runs" ? query.eq("program", RUN) : query.neq("program", RUN)).order("started_at").order("id").range(rows.length, rows.length + PAGE - 1)));
    if (error) throw error;
    rows.push(...(data as Line[]));
    full = data.length === PAGE;
  }
  return {
    totals: totalsOf(rows.map(({ started_at, time_zone, distance_m, ...rest }) => ({ startedAt: started_at, timeZone: time_zone, distance: distance_m ?? undefined, ...rest })), period, kind),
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

/** Ein Jahr und etwas Luft. Mehr als 1000 Trainings liest die Datenbank nicht auf einmal. Das reicht bei fünf pro Woche fast vier Jahre zurück. */
const HISTORY = 372;
/** Der Verlauf jeder Übung. Gerechnet wird hier, damit nicht jeder Satz eines Jahres aufs Handy muss. */
const getAllProgress = cache(() => orNull("Verlauf der Übungen", async (): Promise<Progress[]> => {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(
    supabase.from("workouts").select("started_at, time_zone, sets").neq("program", RUN).order("started_at", { ascending: false }).limit(1000),
  ));
  if (error) throw error;
  return progressOf(data.map(({ started_at, time_zone, sets }) => ({ startedAt: new Date(started_at).toISOString(), timeZone: time_zone, sets })));
}));
export async function getProgress(exercise?: string): Promise<Progress[] | null> {
  const all = await getAllProgress();
  return all && since(exercise ? all.filter((one) => one.exercise === exercise) : all, cutOff(new Date().toISOString().slice(0, 10), HISTORY));
}
/** Bestleistungen aus allen Trainings, auch aus älteren als einem Jahr. */
export async function getRecords(): Promise<RecordOf[] | null> {
  const all = await getAllProgress();
  return all && recordsOf(all);
}

/** Trainingszeit und Erholung der letzten Wochen. Fehlen nur die Messwerte, bleibt die Trainingszeit. */
export const getLoad = (today: string) => orNull("Belastung", async (): Promise<LoadWeek[]> => {
  const supabase = await getAuthClient();
  const start = firstValue(today);
  const [{ data, error }, values] = await Promise.all([
    // Einen Tag Luft, weil der Tag am Ort des Trainings zählt.
    answerInTime(Promise.resolve(supabase.from("workouts").select("started_at, time_zone, seconds, program").gte("started_at", `${shift(firstDay(today), -1)}T00:00:00Z`).order("started_at", { ascending: false }).limit(1000))),
    orNull("Erholung", () => getValuesSince(start, shift(start, 60))),
  ]);
  if (error) throw error;
  return loadWeeks(data.map(({ started_at, time_zone, seconds, program }) => ({ startedAt: new Date(started_at).toISOString(), timeZone: time_zone, seconds, program })), values ?? { sleep: [], pulse: [], hrv: [], steps: [] }, today);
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

/** Die Schritte jedes Tages, soweit eine Uhr sie schickt. */
export const getSteps = () => orNull("Schritte", async () => (await getValues()).steps);
