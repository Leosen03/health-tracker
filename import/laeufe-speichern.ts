import "server-only";
import { StorageError } from "../empfang/speichern";
import type { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { RUN } from "../training/programme";
import { type Known, planRoutes } from "./laeufe";
import type { Route, RoutePoint } from "./strecken";

/** So viele Strecken werden auf einmal nachgesehen. */
const PART = 100;
const edge = (time: string, days: number) => new Date(Date.parse(time) + days * 86_400_000).toISOString();
function check<Data>({ data, error }: { data: Data; error: { code: string } | null }) {
  if (error) throw new StorageError(`Läufe: ${error.code}`);
  return data;
}

/** Speichert Läufe mit den Rechten der angemeldeten Person. Zurück kommt, wie viele Strecken schon da waren. */
export async function saveRoutes(supabase: Awaited<ReturnType<typeof getAuthClient>>, person: string, routes: Route[]) {
  const starts = routes.map(({ startedAt }) => startedAt).sort();
  const rows = check(await answerInTime(Promise.resolve(supabase.from("workouts").select("id, started_at, seconds, distance_m")
    .eq("program", RUN).gte("started_at", edge(starts[0]!, -1)).lte("started_at", edge(starts.at(-1)!, 2)).order("started_at").limit(1000)))) ?? [];
  // In Teilen, weil die Kennungen in der Adresse stehen und die nicht beliebig lang sein darf.
  const parts = Array.from({ length: Math.ceil(rows.length / PART) }, (_, index) => rows.slice(index * PART, (index + 1) * PART).map(({ id }) => id));
  const stored = await Promise.all(parts.map(async (ids) => check(await answerInTime(Promise.resolve(supabase.from("workout_routes").select("workout_id, points").in("workout_id", ids)))) ?? []));
  const drawn = new Map(stored.flat().map(({ workout_id, points }) => [workout_id as string, (points as RoutePoint[]).at(-1)!]));
  const plans = planRoutes(person, routes, rows.map(({ id, started_at, seconds, distance_m }): Known => ({ id, startedAt: started_at, seconds, distance: distance_m, drawn: drawn.get(id) })));

  const added = plans.filter(({ isNew }) => isNew);
  // Kalorien rechnet der Export anders als die App. Unbekannt ist ehrlicher als vermischt.
  if (added.length) check(await answerInTime(Promise.resolve(supabase.from("workouts").insert(added.map(({ id, route: { startedAt, timeZone, seconds, meters } }) => ({
    id, started_at: startedAt, time_zone: timeZone, seconds, name: "Lauf", program: RUN, goal: "keep", kcal: null, sets: [{ exercise: "laufen", set: 1, seconds }], distance_m: meters,
  }))))));
  // Bricht es genau hier ab, findet der nächste Versuch die Läufe wieder und ergänzt die Strecken.
  const missing = plans.filter(({ id }) => !drawn.has(id));
  if (missing.length) check(await answerInTime(Promise.resolve(supabase.from("workout_routes").insert(missing.map(({ id, route: { climb, points } }) => ({ workout_id: id, climb, points }))))));

  // Auch bei Läufen, deren Strecke schon da war: Früher hat der Import den Puls nicht gelesen.
  const beating = plans.filter(({ route }) => route.pulse);
  if (beating.length) {
    const have = new Set((check(await answerInTime(Promise.resolve(supabase.from("workout_pulse").select("workout_id").in("workout_id", beating.map(({ id }) => id))))) ?? []).map(({ workout_id }) => workout_id));
    const fresh = beating.filter(({ id }) => !have.has(id));
    if (fresh.length) check(await answerInTime(Promise.resolve(supabase.from("workout_pulse").insert(fresh.map(({ id, route }) => ({ workout_id: id, ...route.pulse! }))))));
  }
  return routes.length - missing.length;
}
