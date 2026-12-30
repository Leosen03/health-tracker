"use server";

import { refresh } from "next/cache";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { parseGoals } from "../ernaehrung/protokoll";
import { answerInTime } from "../konto/supabase";
import { isId } from "../tagebuch/eintrag";
import { MAX_OWN, isOwn, parseOwn } from "./eigene";
import { parseWorkout } from "./eingabe";
import { MAX_PLANS, type Plan, parsePlan } from "./plaene";
import { parseTrainingGoals } from "./tagesziele";

/** So meldet Postgres eine Kennung, die es schon gibt: Dasselbe Training kam ein zweites Mal. */
const DUPLICATE = "23505";
const REFUSED = "Dieses Training lässt sich nicht speichern.";

/** `final` heißt: Noch einmal senden hilft nicht. */
type Result = { error: string; final?: true } | { done: true };

/** Die Warteschlange sendet von selbst. Deshalb schreibt sie nur in das Konto, in dem trainiert wurde. */
export async function saveWorkout(owner: string, draft: unknown): Promise<Result> {
  try {
    if ((await requirePerson()).id !== owner) return { error: "Hier ist inzwischen ein anderes Konto angemeldet." };
    const parsed = parseWorkout(draft, new Date());
    if ("error" in parsed) return { error: parsed.error, final: true };
    const { id, startedAt, timeZone, distance, ...rest } = parsed.workout;
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("workouts").insert({ id, started_at: startedAt, time_zone: timeZone, ...rest, ...(distance !== undefined && { distance_m: distance }) })));
    if (error?.code === DUPLICATE) {
      // Eigene Trainings findet die Abfrage, fremde nicht.
      const own = await answerInTime(Promise.resolve(supabase.from("workouts").select("id").eq("id", id)));
      if (own.error) return explain("Training", own.error);
      if (own.data.length === 0) return { error: REFUSED, final: true };
    } else if (error) return explain("Training", error);
  } catch (error) {
    return explain("Training", error);
  }
  refresh();
  return { done: true };
}

/** Ein Training, das es nicht mehr gibt, ist auch gelöscht. */
export async function deleteWorkout(id: unknown): Promise<Result> {
  try {
    await requirePerson();
    if (!isId(id)) return { error: "Dieses Training gibt es nicht mehr." };
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("workouts").delete().eq("id", id).select("id")));
    if (error) return explain("Training", error);
  } catch (error) {
    return explain("Training", error);
  }
  refresh();
  return { done: true };
}

type Client = Awaited<ReturnType<typeof getAuthClient>>;

/** Ändert den eigenen Plan, und gibt es ihn noch nicht, legt sie ihn an. Zweimal senden ergibt denselben Plan. */
async function writePlan(supabase: Client, { id, name, days }: Plan): Promise<{ error: string } | null> {
  const change = () => answerInTime(Promise.resolve(supabase.from("training_plans").update({ name, days }).eq("id", id).select("id")));
  const changed = await change();
  if (changed.error) return explain("Trainingsplan", changed.error);
  if (changed.data.length) return null;
  const all = await answerInTime(Promise.resolve(supabase.from("training_plans").select("id").limit(MAX_PLANS)));
  if (all.error) return explain("Trainingsplan", all.error);
  if (all.data.length >= MAX_PLANS) return { error: `Mehr als ${MAX_PLANS} Pläne gehen nicht. Lösch zuerst einen alten.` };
  const { error } = await answerInTime(Promise.resolve(supabase.from("training_plans").insert({ id, name, days })));
  if (error?.code === DUPLICATE) {
    // Ein zweites Senden war schneller, oder die Kennung gehört jemand anderem. Fremde ändert die Abfrage nicht.
    const again = await change();
    if (again.error) return explain("Trainingsplan", again.error);
    return again.data.length ? null : { error: "Dieser Plan lässt sich nicht speichern." };
  }
  return error ? explain("Trainingsplan", error) : null;
}

export async function savePlan(draft: unknown): Promise<{ error: string; day?: number } | { done: true }> {
  try {
    await requirePerson();
    const parsed = parsePlan(draft);
    if ("error" in parsed) return parsed;
    const failed = await writePlan(await getAuthClient(), parsed.plan);
    if (failed) return failed;
  } catch (error) {
    return explain("Trainingsplan", error);
  }
  refresh();
  return { done: true };
}

/** Gespeicherte Trainings bleiben. Ein Plan, den es nicht mehr gibt, ist auch gelöscht. */
export async function deletePlan(id: unknown): Promise<{ error: string } | { done: true }> {
  try {
    await requirePerson();
    if (!isId(id)) return { error: "Diesen Plan gibt es nicht mehr." };
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("training_plans").delete().eq("id", id).select("id")));
    if (error) return explain("Trainingsplan", error);
  } catch (error) {
    return explain("Trainingsplan", error);
  }
  refresh();
  return { done: true };
}

/** Legt eine eigene Übung an. Zweimal senden ergibt dieselbe Übung. */
export async function addExercise(draft: unknown): Promise<{ error: string } | { done: true }> {
  try {
    await requirePerson();
    const parsed = parseOwn(draft);
    if ("error" in parsed) return parsed;
    const supabase = await getAuthClient();
    const all = await answerInTime(Promise.resolve(supabase.from("training_exercises").select("key").limit(MAX_OWN)));
    if (all.error) return explain("Eigene Übung", all.error);
    if (!all.data.some(({ key }) => key === parsed.key)) {
      if (all.data.length >= MAX_OWN) return { error: `Mehr als ${MAX_OWN} eigene Übungen gehen nicht.` };
      const { error } = await answerInTime(Promise.resolve(supabase.from("training_exercises").insert(parsed)));
      // Ein zweites Senden war schneller.
      if (error && error.code !== DUPLICATE) return explain("Eigene Übung", error);
    }
  } catch (error) {
    return explain("Eigene Übung", error);
  }
  refresh();
  return { done: true };
}

/** Ändert Namen oder Sichtbarkeit. Der Schlüssel bleibt, deshalb stimmen Pläne und alte Trainings weiter. */
async function changeExercise(key: unknown, values: { name: string } | { hidden: boolean }): Promise<{ error: string } | { done: true }> {
  try {
    await requirePerson();
    if (typeof key !== "string" || !isOwn(key)) return { error: "Diese Übung gibt es nicht mehr." };
    const supabase = await getAuthClient();
    const { data, error } = await answerInTime(Promise.resolve(supabase.from("training_exercises").update(values).eq("key", key).select("key")));
    if (error) return explain("Eigene Übung", error);
    if (!data.length) return { error: "Diese Übung gibt es nicht mehr." };
  } catch (error) {
    return explain("Eigene Übung", error);
  }
  refresh();
  return { done: true };
}

export async function renameExercise(draft: unknown) {
  const parsed = parseOwn(draft);
  return "error" in parsed ? parsed : changeExercise(parsed.key, { name: parsed.name });
}

/** Nimmt die Übung aus der Liste, mit `false` wieder auf. Pläne und alte Trainings behalten sie immer. */
export async function hideExercise(key: unknown, hidden?: unknown) {
  return changeExercise(key, { hidden: hidden !== false });
}

/** Eine Zeile je Person: ändern, und gibt es noch keine, anlegen. */
async function writeOwn(supabase: Client, person: string, table: "training_goals" | "nutrition_goals", values: Record<string, number | string | null>) {
  const change = () => answerInTime(Promise.resolve(supabase.from(table).update(values).eq("person_id", person).select("person_id")));
  const changed = await change();
  if (changed.error || changed.data.length) return changed.error;
  const { error } = await answerInTime(Promise.resolve(supabase.from(table).insert(values)));
  // Ein anderes Gerät war gerade schneller.
  return error?.code === DUPLICATE ? (await change()).error : error;
}

/** Übernimmt einen Vorschlag: Plan, Trainingsziele und auf Wunsch die Ziele der Ernährung. Bricht es ab, holt ein zweites Senden den Rest nach. */
export async function adoptPlan(input: { plan: unknown; goals: unknown; food: unknown }): Promise<{ error: string } | { done: true }> {
  try {
    const { id: person } = await requirePerson();
    const { plan, goals, food } = input ?? {};
    const parsed = parsePlan(plan);
    if ("error" in parsed) return { error: parsed.error };
    const wanted = parseTrainingGoals(goals);
    const eat = food === null || food === undefined ? null : parseGoals(food);
    if (!wanted || (eat && "errors" in eat)) return { error: "Lade die Seite neu und versuch es noch einmal." };
    const supabase = await getAuthClient();
    const failed = await writePlan(supabase, parsed.plan);
    if (failed) return failed;
    const { goal, steps, runs, runMinutes } = wanted;
    const missed = await writeOwn(supabase, person, "training_goals", { goal, steps, runs, run_minutes: runMinutes });
    if (missed) return explain("Trainingsziele", missed);
    if (eat) {
      // Das Wasserziel bleibt, wie es ist.
      const { kcal, protein, fat, carbohydrates } = eat.goals;
      const error = await writeOwn(supabase, person, "nutrition_goals", { kcal, protein, fat, carbohydrates });
      if (error) return explain("Ernährungsziele", error);
    }
  } catch (error) {
    return explain("Trainingsplan", error);
  }
  refresh();
  return { done: true };
}
