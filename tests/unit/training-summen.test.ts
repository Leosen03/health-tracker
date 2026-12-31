import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getTotals } from "../../training/daten";
import { createDatabase, restAs } from "../support/supabase";

// Erfundene Personen und Trainings. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite, broken: false }));

vi.mock("server-only", () => ({}));
vi.mock("../../konto/sitzung", () => ({
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        if (state.broken) return Response.json({ code: "PGRST000", message: "nicht erreichbar" }, { status: 503 });
        const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, init?.method ?? "GET", new URL(String(input)), {});
        return Response.json(data, { status });
      },
    },
  }),
}));

const year = { view: "jahr", day: "2026-06-01" } as const;
/** So viele Trainings übers Jahr verteilt, jedes mit 26 Kraftsätzen zu 8 Wiederholungen und einmal Aufwärmen. */
const fill = (person: string, count: number, program = "gym") => state.db.query(`
  insert into public.workouts (id, person_id, started_at, time_zone, seconds, name, program, goal, kcal, sets)
  select gen_random_uuid(), $1, timestamptz '2026-01-01T10:00:00Z' + n * interval '360 days' / $2::int, 'Europe/Berlin', 3600, 'Erfunden', $3, 'build', 300,
    (select jsonb_agg(jsonb_build_object('exercise', 'bankdruecken', 'set', s, 'reps', 8, 'weight', 62.5)) from generate_series(1, 26) s) || '[{"exercise":"armkreisen","set":1,"seconds":45}]'
  from generate_series(0, $2::int - 1) n`, [person, count, program]);

beforeAll(async () => { state.db = await createDatabase(); });
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate public.workout_pulse, public.workout_routes, public.workouts");
  state.person = PERSON_A;
  state.broken = false;
});

test("ein Jahr mit 700 Trainings stimmt und ist in einer Sekunde da", async () => {
  await fill(PERSON_A, 700);
  await fill(PERSON_A, 5, "lauf");
  await fill(PERSON_B, 3);
  const start = performance.now();
  const found = await getTotals(year, "workouts");
  const took = performance.now() - start;
  console.info(`700 Trainings: ${Math.round(took)} ms`);
  expect(found!.totals).toEqual({ count: 700, seconds: 2_520_000, sets: 18_200, reps: 145_600, kcal: 210_000, meters: 0, known: { kcal: 700, meters: 0 } });
  expect((await getTotals(year, "runs"))!.totals.count).toBe(5);
  expect(took).toBeLessThan(1000);
  // Aufs Gerät geht nur wenig, egal wie viele es sind.
  expect(JSON.stringify(found).length).toBeLessThan(3000);
});

test("die Strecke kommt aus der Datenbank, ohne Strecke ist sie unbekannt", async () => {
  await fill(PERSON_A, 3, "lauf");
  await state.db.query("update public.workouts set distance_m = 6200 where id in (select id from public.workouts limit 2)");
  expect((await getTotals(year, "runs"))!.totals).toMatchObject({ count: 3, meters: 12_400, known: { meters: 2 } });
});

test("mehr als 1000 zählen alle, obwohl die Datenbank nie mehr auf einmal schickt", async () => {
  await fill(PERSON_A, 1100);
  expect((await getTotals(year, "workouts"))!.totals.count).toBe(1100);
});

test("die zuletzt gespeicherten sind bekannt, auch wenn sie lange zurückliegen", async () => {
  await fill(PERSON_A, 200);
  const id = "00000000-0000-4000-8000-0000000000e0";
  await state.db.query(`insert into public.workouts (id, person_id, started_at, time_zone, seconds, name, program, goal, sets, created_at)
    values ($1, $2, '2026-01-02T10:00:00Z', 'Europe/Berlin', 60, 'Erfunden', 'gym', 'build', '[{"exercise":"bankdruecken","set":1,"reps":8}]', now() + interval '1 minute')`, [id, PERSON_A]);
  expect((await getTotals(year, "workouts"))!.saved).toContain(id);
});

test("bei einer Störung gibt es keine Summe statt einer falschen", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  state.broken = true;
  expect(await getTotals(year, "workouts")).toBeNull();
});
