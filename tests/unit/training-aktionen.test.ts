import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { deleteWorkout, saveWorkout } from "../../training/aktionen";
import { getWorkout, getWorkouts } from "../../training/daten";
import { createDatabase, restAs } from "../support/supabase";

// Erfundene Personen und Trainings. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const ID = "00000000-0000-4000-8000-0000000000e0";
const NOW = new Date("2026-01-15T18:30:00Z");
const FAILED = { error: "Das hat nicht geklappt. Versuch es später noch einmal." };
const REFUSED = { error: "Dieses Training lässt sich nicht speichern.", final: true };
const workout = {
  id: ID, startedAt: "2026-01-15T17:00:00.000Z", timeZone: "Europe/Berlin", seconds: 3600, name: "Oberkörper A", program: "gym", goal: "build", kcal: 310,
  sets: [{ exercise: "armkreisen", set: 1, seconds: 45 }, { exercise: "bankdruecken", set: 1, reps: 8, weight: 62.5 }],
};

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

const rows = async () => (await state.db.query<{ id: string; person_id: string }>("select id, person_id from public.workouts order by person_id, id")).rows;

beforeAll(async () => {
  state.db = await createDatabase();
});
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate public.workout_pulse, public.workout_routes, public.workouts");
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

test("gespeichert und genauso wieder gelesen, das neueste zuerst", async () => {
  const later = { ...workout, id: ID.replace("e0", "e1"), startedAt: "2026-01-15T18:00:00.000Z", kcal: null };
  expect(await saveWorkout(PERSON_A, workout)).toEqual({ done: true });
  expect(await saveWorkout(PERSON_A, later)).toEqual({ done: true });
  expect(await getWorkouts()).toEqual([later, workout]);
});

test("ein einzelnes Training findet nur sein Besitzer, und Unsinn in der Adresse stört nicht", async () => {
  await saveWorkout(PERSON_A, workout);
  expect(await getWorkout(ID)).toEqual([workout]);
  expect(await getWorkout("1; drop table workouts")).toEqual([]);
  state.person = PERSON_B;
  expect(await getWorkout(ID)).toEqual([]);
  state.broken = true;
  expect(await getWorkout(ID)).toBeNull();
});

test("Übersicht und Läufe laden getrennt", async () => {
  const run = { ...workout, id: ID.replace("e0", "e1"), startedAt: "2026-01-15T18:00:00.000Z", name: "Lauf", program: "lauf", sets: [{ exercise: "laufen", set: 1, seconds: 1800 }] };
  await saveWorkout(PERSON_A, workout);
  await saveWorkout(PERSON_A, run);
  expect([await getWorkouts("workouts"), await getWorkouts("runs")]).toEqual([[workout], [run]]);
});

const run = { ...workout, name: "Lauf", program: "lauf", seconds: 1800, sets: [{ exercise: "laufen", set: 1, seconds: 1800 }] };

test("ein Lauf mit Strecke kommt genauso zurück, einer ohne hat keine", async () => {
  const [far, plain] = [{ ...run, distance: 5230 }, { ...run, id: ID.replace("e0", "e1"), startedAt: "2026-01-15T16:00:00.000Z" }];
  // So liegen Läufe auf Geräten, die vor der Strecke eingetragen wurden.
  expect(await saveWorkout(PERSON_A, plain)).toEqual({ done: true });
  expect(await saveWorkout(PERSON_A, far)).toEqual({ done: true });
  expect(await getWorkouts("runs")).toEqual([far, plain]);
  expect("distance" in (await getWorkouts("runs"))![1]!).toBe(false);
});

test("eine unmögliche Strecke lehnt der Server ab", async () => {
  for (const change of [{ distance: 99 }, { distance: 100_001 }, { distance: 5230.5 }, { distance: "5230" }, { distance: null }, { distance: -1 }, { distance: 15_001 }]) {
    expect(await saveWorkout(PERSON_A, { ...run, ...change }), JSON.stringify(change)).toEqual(REFUSED);
  }
  expect(await saveWorkout(PERSON_A, { ...workout, distance: 5230 })).toEqual(REFUSED);
  expect(await rows()).toEqual([]);
  // 30 km/h ist die Grenze.
  expect(await saveWorkout(PERSON_A, { ...run, distance: 15_000 })).toEqual({ done: true });
});

test("zweimal gesendet ergibt ein Training", async () => {
  await saveWorkout(PERSON_A, workout);
  expect(await saveWorkout(PERSON_A, { ...workout, name: "Anders" })).toEqual({ done: true });
  expect(await getWorkouts()).toEqual([workout]);
});

test("der andere sieht und löscht nichts, und eine fremde Kennung wird abgelehnt", async () => {
  await saveWorkout(PERSON_A, workout);
  state.person = PERSON_B;
  expect(await getWorkouts()).toEqual([]);
  expect(await deleteWorkout(ID)).toEqual({ done: true });
  expect(await saveWorkout(PERSON_B, workout)).toEqual(REFUSED);
  expect(await rows()).toEqual([{ id: ID, person_id: PERSON_A }]);
});

test("ein wartendes Training landet nie im Konto des anderen", async () => {
  state.person = PERSON_B;
  expect(await saveWorkout(PERSON_A, workout)).toEqual({ error: "Hier ist inzwischen ein anderes Konto angemeldet." });
  expect(await rows()).toEqual([]);
});

test("Unsinn wird endgültig abgelehnt, eine Störung nicht", async () => {
  expect(await saveWorkout(PERSON_A, { ...workout, sets: [] })).toEqual(REFUSED);
  state.broken = true;
  expect(await saveWorkout(PERSON_A, workout)).toEqual(FAILED);
  expect(await deleteWorkout(ID)).toEqual(FAILED);
  expect(await getWorkouts()).toBeNull();
});

test("löschen, auch zweimal", async () => {
  await saveWorkout(PERSON_A, workout);
  expect(await deleteWorkout(ID)).toEqual({ done: true });
  expect(await deleteWorkout(ID)).toEqual({ done: true });
  expect(await deleteWorkout("1; drop table workouts")).toEqual({ error: "Dieses Training gibt es nicht mehr." });
  expect(await rows()).toEqual([]);
});
