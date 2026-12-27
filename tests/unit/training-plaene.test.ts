import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { adoptPlan, deletePlan, savePlan, saveWorkout } from "../../training/aktionen";
import { getBoard, getPlans, getProgress, getTrainingGoals } from "../../training/daten";
import { createDatabase, restAs } from "../support/supabase";

// Erfundene Personen, Pläne und Trainings. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const ID = "00000000-0000-4000-8000-0000000000e0";
const NOW = new Date("2026-01-15T18:30:00Z");
const FAILED = { error: "Das hat nicht geklappt. Versuch es später noch einmal." };
const item = { exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 };
const plan = { id: ID, name: "Mein Plan", days: [{ name: "Tag 1", items: [item] }] };
const goals = { goal: "lose", steps: 9000, runs: 2, runMinutes: 30 };
const food = { kcal: "2100", protein: "160", fat: "70", carbohydrates: "200" };
const RELOAD = { error: "Lade die Seite neu und versuch es noch einmal." };

const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite, broken: false }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person, email: "a@example.test" };
  },
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        if (state.broken) return Response.json({ code: "PGRST000", message: "nicht erreichbar" }, { status: 503 });
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, init?.method ?? "GET", new URL(String(input)), body);
        return Response.json(data, { status });
      },
    },
  }),
}));

const rows = async (table: string) => (await state.db.query<Record<string, unknown>>(`select * from public.${table} order by person_id`)).rows;

beforeAll(async () => {
  state.db = await createDatabase();
});
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate public.workouts, public.training_plans, public.training_goals, public.nutrition_goals");
  state.person = PERSON_A;
  state.broken = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("ein Plan wird angelegt, geändert und genauso wieder gelesen", async () => {
  expect(await savePlan(plan)).toEqual({ done: true });
  expect(await savePlan(plan)).toEqual({ done: true });
  expect(await getPlans()).toEqual([plan]);
  const changed = { ...plan, name: "Anders", days: [...plan.days, { name: "Tag 2", items: [{ ...item, exercise: "kniebeuge", sets: 5 }] }] };
  expect(await savePlan(changed)).toEqual({ done: true });
  expect(await getPlans()).toEqual([changed]);
  expect(await deletePlan(ID)).toEqual({ done: true });
  expect(await deletePlan(ID)).toEqual({ done: true });
  expect(await getPlans()).toEqual([]);
});

test("zweimal gleichzeitig gesendet ergibt einen Plan", async () => {
  expect(await Promise.all([savePlan(plan), savePlan(plan)])).toEqual([{ done: true }, { done: true }]);
  expect(await rows("training_plans")).toHaveLength(1);
});

test("der andere sieht, ändert und löscht nichts, auch nicht mit derselben Kennung", async () => {
  await savePlan(plan);
  state.person = PERSON_B;
  expect(await getPlans()).toEqual([]);
  expect(await savePlan({ ...plan, name: "Übernommen" })).toEqual({ error: "Dieser Plan lässt sich nicht speichern." });
  expect(await deletePlan(ID)).toEqual({ done: true });
  expect(await rows("training_plans")).toMatchObject([{ person_id: PERSON_A, name: "Mein Plan" }]);
});

test("Unsinn und zu viele Pläne werden abgelehnt", async () => {
  expect(await savePlan({ ...plan, days: [{ name: "Leer", items: [] }] })).toEqual({ error: "„Leer“ hat noch keine Übung.", day: 0 });
  expect(await savePlan(null)).toHaveProperty("error");
  expect(await deletePlan("1; drop table training_plans")).toEqual({ error: "Diesen Plan gibt es nicht mehr." });
  for (let index = 0; index < 20; index++) await savePlan({ ...plan, id: `00000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}` });
  expect(await savePlan(plan)).toEqual({ error: "Mehr als 20 Pläne gehen nicht. Lösch zuerst einen alten." });
});

test("bei einer Störung meldet sich das Speichern, und die Seite bekommt null statt eines Absturzes", async () => {
  state.broken = true;
  expect(await Promise.all([savePlan(plan), deletePlan(ID), adoptPlan({ plan, goals, food })])).toEqual([FAILED, FAILED, FAILED]);
  const [plans, wanted, progress, board] = await Promise.all([getPlans(), getTrainingGoals(), getProgress(), getBoard(PERSON_A)]);
  expect([plans, wanted, progress]).toEqual([null, null, null]);
  expect(board).toEqual({ food: null, foodGoals: null, steps: null, weights: null });
});

test("ein Vorschlag setzt Plan und Ziele, das Wasserziel bleibt", async () => {
  await state.db.query("insert into public.nutrition_goals (person_id, kcal, water) values ($1, 2500, 2000), ($2, 1900, 1500)", [PERSON_A, PERSON_B]);
  expect(await adoptPlan({ plan, goals, food })).toEqual({ done: true });
  expect(await adoptPlan({ plan, goals: { ...goals, runs: null, runMinutes: null }, food })).toEqual({ done: true });
  expect(await getPlans()).toEqual([plan]);
  expect(await getTrainingGoals()).toEqual({ goal: "lose", steps: 9000, runs: null, runMinutes: null });
  expect(await rows("nutrition_goals")).toMatchObject([{ kcal: 2100, protein: 160, fat: 70, carbohydrates: 200, water: 2000 }, { kcal: 1900, water: 1500 }]);
});

test("ohne Häkchen bleiben die Ernährungsziele, und Falsches ändert gar nichts", async () => {
  expect(await adoptPlan({ plan, goals: { ...goals, steps: 5 }, food })).toEqual(RELOAD);
  expect(await adoptPlan({ plan, goals, food: { kcal: "viel" } })).toEqual(RELOAD);
  expect(await rows("training_plans")).toEqual([]);
  expect(await adoptPlan({ plan, goals, food: null })).toEqual({ done: true });
  expect(await rows("nutrition_goals")).toEqual([]);
  expect(await rows("training_goals")).toHaveLength(1);
});

test("eine Übung, die es nicht mehr gibt, fällt aus dem Plan, der Rest bleibt", async () => {
  await state.db.query("insert into public.training_plans (id, person_id, name, days) values ($1, $2, 'Alt', $3)", [ID, PERSON_A, JSON.stringify([{ name: "A", items: [{ ...item, exercise: "gibt-es-nicht" }, item] }, { name: "B", items: [{ ...item, exercise: "gibt-es-nicht" }] }])]);
  expect(await getPlans()).toEqual([{ id: ID, name: "Alt", days: [{ name: "A", items: [item] }] }]);
});

test("der Verlauf reicht ein Jahr zurück und zeigt nur eigene Trainings", async () => {
  const workout = { timeZone: "Europe/Berlin", seconds: 3600, name: "Tag 1", program: "eigen", goal: "build", kcal: null, sets: [{ exercise: "bankdruecken", set: 1, reps: 10, weight: 60 }] };
  await saveWorkout(PERSON_A, { ...workout, id: ID, startedAt: "2026-01-15T17:00:00.000Z" });
  await state.db.query("insert into public.workouts (id, person_id, started_at, time_zone, seconds, name, program, goal, sets) select gen_random_uuid(), $1, day::timestamptz, 'Europe/Berlin', 60, 'Tag 1', 'gym', 'keep', $2 from unnest(array['2025-02-01','2024-12-01']) day", [PERSON_A, JSON.stringify(workout.sets)]);
  expect((await getProgress("bankdruecken"))!.map(({ points }) => points.map(({ day, best }) => [day, best]))).toEqual([[["2025-02-01", 80], ["2026-01-15", 80]]]);
  expect(await getProgress("kniebeuge")).toEqual([]);
  state.person = PERSON_B;
  expect(await getProgress()).toEqual([]);
});
