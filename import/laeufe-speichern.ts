import "server-only";
import { StorageError } from "../empfang/speichern";
import type { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { RUN } from "../training/programme";
import { type Known, planRoutes } from "./laeufe";
import { TIME_ZONE } from "./rechnen";
import type { Route } from "./strecken";

const edge = (time: string, days: number) => new Date(Date.parse(time) + days * 86_400_000).toISOString();
function check<Data>({ data, error }: { data: Data; error: { code: string } | null }) {
  if (error) throw new StorageError(`Läufe: ${error.code}`);
  return data;
}

/** Speichert Läufe mit den Rechten der angemeldeten Person. Zurück kommt, wie viele Strecken schon da waren. */
export async function saveRoutes(supabase: Awaited<ReturnType<typeof getAuthClient>>, person: string, routes: Route[]) {
  const starts = routes.map(({ startedAt }) => startedAt).sort();
  const known = check(await answerInTime(Promise.resolve(supabase.from("workouts").select("id, started_at, seconds, distance_m")
    .eq("program", RUN).gte("started_at", edge(starts[0]!, -1)).lte("started_at", edge(starts.at(-1)!, 1)).order("started_at").limit(1000))));
  const plans = planRoutes(person, routes, (known ?? []).map(({ id, started_at, seconds, distance_m }): Known => ({ id, startedAt: started_at, seconds, distance: distance_m })));

  const old = plans.filter(({ isNew }) => !isNew).map(({ id }) => id);
  const drawn = new Set(old.length ? (check(await answerInTime(Promise.resolve(supabase.from("workout_routes").select("workout_id").in("workout_id", old)))) ?? []).map(({ workout_id }) => workout_id as string) : []);

  const added = plans.filter(({ isNew }) => isNew);
  // Kalorien rechnet der Export anders als die App. Unbekannt ist ehrlicher als vermischt.
  if (added.length) check(await answerInTime(Promise.resolve(supabase.from("workouts").insert(added.map(({ id, route: { startedAt, seconds, meters } }) => ({
    id, started_at: startedAt, time_zone: TIME_ZONE, seconds, name: "Lauf", program: RUN, goal: "keep", kcal: null, sets: [{ exercise: "laufen", set: 1, seconds }], distance_m: meters,
  }))))));
  // Bricht es genau hier ab, findet der nächste Versuch die Läufe wieder und ergänzt die Strecken.
  const missing = plans.filter(({ id }) => !drawn.has(id));
  if (missing.length) check(await answerInTime(Promise.resolve(supabase.from("workout_routes").insert(missing.map(({ id, route: { climb, points } }) => ({ workout_id: id, climb, points }))))));
  return routes.length - missing.length;
}
