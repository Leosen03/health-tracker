import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { usualHome } from "../../heute/startseite";
import { saveHome } from "../../heute/startseite-aktion";
import { getHome } from "../../heute/startseite-daten";
import { getWatch } from "../../konto/uhr";
import { saveWatch } from "../../konto/uhr-aktion";
import { MAX_OWN, keyFor } from "../../training/eigene";
import { addExercise, hideExercise, renameExercise } from "../../training/aktionen";
import { getOwnExercises } from "../../training/daten";
import { createDatabase, restAs } from "../support/supabase";

// Erfundene Personen. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const FAILED = { error: "Das hat nicht geklappt. Versuch es später noch einmal." };
const RELOAD = { error: "Lade die Seite neu und versuch es noch einmal." };
const key = keyFor("00000000-0000-4000-8000-0000000000aa", { equipment: "machine", kind: "reps", sides: false, main: ["quads"], support: [] });
const own = { key, name: "Belt Squat" };

const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite, broken: false }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => ({ id: state.person, email: "a@example.test" }),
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
  await state.db.exec("truncate public.settings, public.training_exercises");
  state.person = PERSON_A;
  state.broken = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => void vi.restoreAllMocks());

test("die Startseite wird gespeichert, geändert, geleert und zurückgesetzt", async () => {
  expect(await getHome()).toEqual({ home: usualHome, own: false });
  for (const home of [["training", "food"], ["food", "training", "week"], []]) {
    expect(await saveHome(home)).toEqual({ done: true });
    expect(await saveHome(home)).toEqual({ done: true });
    expect(await getHome()).toEqual({ home, own: true });
  }
  expect(await rows("settings")).toHaveLength(1);
  expect(await saveHome(null)).toEqual({ done: true });
  expect(await getHome()).toEqual({ home: usualHome, own: false });
});

test("Uhr und Startseite teilen sich eine Zeile und überschreiben sich nicht", async () => {
  await saveHome(["food"]);
  expect(await getWatch()).toBeUndefined();
  expect(await saveWatch("garmin")).toBeUndefined();
  await saveHome(["training"]);
  expect(await rows("settings")).toEqual([{ person_id: PERSON_A, watch: "garmin", home: ["training", "ohne-kugel"] }]);
});

test("jede Person hat ihre eigene Startseite", async () => {
  await saveHome(["food"]);
  state.person = PERSON_B;
  expect(await getHome()).toEqual({ home: usualHome, own: false });
  await saveHome(["training"]);
  state.person = PERSON_A;
  expect(await getHome()).toEqual({ home: ["food"], own: true });
});

test("Unsinn wird abgelehnt, eine Störung gemeldet, ohne etwas zu ändern", async () => {
  await saveHome(["food"]);
  for (const wrong of [undefined, "food", ["x"], ["food", "food"], {}]) expect(await saveHome(wrong)).toEqual(RELOAD);
  state.broken = true;
  expect(await saveHome(["training"])).toEqual(FAILED);
  expect(await getHome()).toBeNull();
  state.broken = false;
  expect(await getHome()).toEqual({ home: ["food"], own: true });
});

test("eine eigene Übung wird angelegt, umbenannt und aus der Liste genommen", async () => {
  expect(await addExercise(own)).toEqual({ done: true });
  expect(await addExercise(own)).toEqual({ done: true });
  expect(await getOwnExercises()).toEqual([{ ...own, hidden: false }]);
  expect(await renameExercise({ key, name: " Gürtel-Kniebeuge " })).toEqual({ done: true });
  expect(await hideExercise(key, false)).toEqual({ done: true });
  expect((await getOwnExercises())![0]).toMatchObject({ hidden: false });
  expect(await hideExercise(key)).toEqual({ done: true });
  // Der Name bleibt lesbar, sonst wüsste ein altes Training nicht mehr, was das war.
  expect(await getOwnExercises()).toEqual([{ key, name: "Gürtel-Kniebeuge", hidden: true }]);
});

test("fremde Übungen sieht und ändert niemand, derselbe Schlüssel ist trotzdem erlaubt", async () => {
  await addExercise(own);
  state.person = PERSON_B;
  expect(await getOwnExercises()).toEqual([]);
  expect(await renameExercise({ key, name: "Fremd" })).toEqual({ error: "Diese Übung gibt es nicht mehr." });
  expect(await hideExercise(key)).toEqual({ error: "Diese Übung gibt es nicht mehr." });
  expect(await addExercise({ key, name: "Meine" })).toEqual({ done: true });
  expect(await rows("training_exercises")).toMatchObject([{ person_id: PERSON_A, name: "Belt Squat", hidden: false }, { person_id: PERSON_B, name: "Meine" }]);
});

test("falsche Angaben und zu viele Übungen", async () => {
  expect(await addExercise({ key: "bankdruecken", name: "x" })).toEqual({ error: "Diese Übung lässt sich nicht speichern." });
  expect(await addExercise({ key, name: " " })).toHaveProperty("error");
  for (const wrong of [undefined, 5, "bankdruecken", key.replace("aa-", "ab-")]) expect(await hideExercise(wrong)).toEqual({ error: "Diese Übung gibt es nicht mehr." });
  await state.db.query("insert into public.training_exercises (person_id, key, name) select $1, 'eigen-' || gen_random_uuid() || '-ar-a-', 'x' from generate_series(1, $2::int)", [PERSON_A, MAX_OWN]);
  expect(await addExercise(own)).toEqual({ error: "Mehr als 200 eigene Übungen gehen nicht." });
});

test("bei einer Störung fehlen nur die Namen, und Anlegen sagt, dass es nicht geklappt hat", async () => {
  state.broken = true;
  // Lesen wiederholt die Bibliothek bis zu vier Sekunden lang, deshalb beides gleichzeitig.
  expect(await Promise.all([addExercise(own), getOwnExercises()])).toEqual([FAILED, null]);
});
