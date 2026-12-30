import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { GET as getPhoto } from "../../app/eintragen/ernaehrung/fotos/[id]/route";
import { GET as exportData } from "../../app/konto/export/route";
import { MAX_PHOTO } from "../../ernaehrung/foto";
import { getRecipe, getRecipes } from "../../ernaehrung/rezept-daten";
import { removeRecipePhoto, saveRecipePhoto } from "../../ernaehrung/rezeptfoto-aktionen";
import { END, HEAD, PLACE, START, TABLES, jpeg, scan } from "../support/jpeg";
import { createDatabase, restAs } from "../support/supabase";

// Erfundene Personen, Rezepte und Bilder. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const [A, B] = ["a", "b"].map((end) => `00000000-0000-4000-8000-00000000000${end}`) as [string, string];
const PORRIDGE = "00000000-0000-4000-8000-0000000000d1";
const OTHERS = "00000000-0000-4000-8000-0000000000d2";
const FAILED = { error: "Das hat nicht geklappt. Versuch es später noch einmal." };
const GONE = { error: "Das Rezept gibt es nicht mehr." };
const DONE = { done: true };

const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite, broken: false }));

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person, email: "a@example.test", consent: true };
  },
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        if (state.broken) return Response.json({ code: "PGRST000", message: "nicht erreichbar" }, { status: 503 });
        const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, init?.method ?? "GET", new URL(String(input)), init?.body ? JSON.parse(String(init.body)) : {});
        return Response.json(data, { status });
      },
    },
  }),
}));

const upload = (file: Buffer | string, recipe: string = PORRIDGE) => {
  const form = new FormData();
  form.set("recipe", recipe);
  form.set("photo", typeof file === "string" ? file : new Blob([new Uint8Array(file)], { type: "image/jpeg" }));
  return saveRecipePhoto(form);
};
const stored = async () => (await state.db.query<{ recipe_id: string; id: string; content: string }>("select recipe_id, id, content from public.recipe_photos order by recipe_id")).rows;
const fetchPhoto = (id: string) => getPhoto(new Request("http://localhost/"), { params: Promise.resolve({ id }) });

beforeAll(async () => {
  vi.stubEnv("FOTO_SCHLUESSEL", Buffer.alloc(32, "test").toString("base64"));
  state.db = await createDatabase();
});
afterAll(() => {
  vi.unstubAllEnvs();
  return state.db.close();
});
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(state, { person: A, broken: false });
  await state.db.exec("truncate public.recipes, public.recipe_items, public.recipe_photos, public.weight_photos");
  await state.db.query("insert into public.recipes (id, person_id, name) values ($1, $2, 'Porridge'), ($3, $4, 'Fremdes')", [PORRIDGE, A, OTHERS, B]);
});

test("speichern, ansehen, ersetzen und entfernen, in der Datenbank steht nur Verschlüsseltes", async () => {
  expect((await getRecipe(PORRIDGE))!.photo).toBeNull();
  expect(await upload(jpeg())).toEqual(DONE);
  const [first] = await stored();
  expect(Buffer.from(first!.content, "base64").includes("JFIF")).toBe(false);
  expect((await getRecipes()).map(({ name, photo }) => [name, photo])).toEqual([["Porridge", first!.id]]);
  const answer = await fetchPhoto(first!.id);
  expect(Object.fromEntries(answer.headers)).toMatchObject({ "content-type": "image/jpeg", "cache-control": "private, no-store" });
  expect(Buffer.from(await answer.arrayBuffer())).toEqual(jpeg());

  // Doppelt gesendet bleibt es ein Foto. Die alte Adresse führt ins Leere.
  expect(await upload(jpeg(99))).toEqual(DONE);
  expect(await upload(jpeg(99))).toEqual(DONE);
  const [second, ...more] = await stored();
  expect(more).toEqual([]);
  expect((await fetchPhoto(first!.id)).status).toBe(404);
  // Ein altes Blatt auf einem zweiten Gerät entfernt nicht, was es nie gezeigt hat.
  expect(await removeRecipePhoto(first!.id)).toEqual({ done: false });
  expect(await stored()).toHaveLength(1);
  expect(await removeRecipePhoto(second!.id)).toEqual(DONE);
  expect(await removeRecipePhoto(second!.id)).toEqual({ done: false });
  expect(await stored()).toEqual([]);
  expect((await getRecipe(PORRIDGE))!.photo).toBeNull();
});

test("mit dem fremden Konto: weder ansehen noch ersetzen noch entfernen, und nichts verrät, dass es das Foto gibt", async () => {
  state.person = B;
  await upload(jpeg(), OTHERS);
  const before = await stored();
  state.person = A;
  const [strange, missing] = [await fetchPhoto(before[0]!.id), await fetchPhoto(OTHERS)];
  expect([strange.status, missing.status]).toEqual([404, 404]);
  expect(await strange.text()).toBe(await missing.text());
  expect(Object.fromEntries(strange.headers)).toEqual(Object.fromEntries(missing.headers));
  expect(await upload(jpeg(), OTHERS)).toEqual(GONE);
  expect(await upload(jpeg(), before[0]!.id)).toEqual(GONE); // ein Rezept, das es gar nicht gibt
  await removeRecipePhoto(before[0]!.id);
  expect((await getRecipes()).map(({ photo }) => photo)).toEqual([null]);
  expect(await stored()).toEqual(before);
});

test("ohne Anmeldung führt jeder Weg zur Anmeldung", async () => {
  state.person = "";
  for (const attempt of [() => upload(jpeg()), () => removeRecipePhoto(PORRIDGE), () => fetchPhoto(PORRIDGE)]) await expect(attempt()).rejects.toThrow("NEXT_REDIRECT");
});

test.each([
  ["PNG", Buffer.from("\x89PNG\r\n\x1a\nrest", "latin1")],
  ["HTML", Buffer.from("<script>alert(1)</script>")],
  ["nur der Anfang eines JPEG", Buffer.from([0xff, 0xd8, 0xff, 0xe0])],
  ["mit Aufnahmeort", Buffer.concat([START, HEAD, PLACE, TABLES, scan(), END])],
  ["mit Angaben hinter dem Bild", Buffer.concat([jpeg(), PLACE])],
  ["zu groß", jpeg(MAX_PHOTO)],
  ["leer", Buffer.alloc(0)],
  ["Text statt Datei", "foto"],
])("abgelehnt: %s, und das bisherige Foto bleibt", async (_, file) => {
  await upload(jpeg());
  const before = await stored();
  expect(await upload(file)).toEqual({ error: "Dieses Foto lässt sich nicht verwenden. Nimm ein anderes." });
  expect(await stored()).toEqual(before);
});

test("abgelehnt: gar kein Formular, keine Kennung", async () => {
  expect(await saveRecipePhoto(null as unknown as FormData)).toEqual(GONE);
  expect(await upload(jpeg(), "../../konto")).toEqual(GONE);
  expect((await fetchPhoto("../../konto")).status).toBe(404);
  await removeRecipePhoto({ neq: "x" } as unknown as string);
  expect(await stored()).toEqual([]);
});

test("ist der Platz voll, nennt die App den Grund, und das bisherige Foto bleibt", async () => {
  await upload(jpeg());
  const before = await stored();
  for (let n = 0; n < 7; n++) await state.db.query("insert into public.weight_photos (person_id, id, content) values ($1, gen_random_uuid(), repeat('A', $2::int))", [A, n < 6 ? 3_000_000 : 1_998_000]);
  await state.db.query("insert into public.recipes (id, person_id, name) values ($1, $2, 'Suppe')", [A, A]);
  expect(await upload(jpeg(5000), A)).toEqual({ error: expect.stringMatching(/^Dein Platz für Fotos ist voll\./) });
  expect(await stored()).toEqual(before);
});

test("bei einer Störung und ohne Schlüssel gibt es eine Erklärung und keine halben Sachen", async () => {
  await upload(jpeg());
  const before = await stored();
  vi.mocked(refresh).mockClear();
  state.broken = true;
  expect(await upload(jpeg())).toEqual(FAILED);
  expect(await removeRecipePhoto(before[0]!.id)).toEqual(FAILED);
  expect(refresh).not.toHaveBeenCalled(); // Neu geladen, ersetzte die Fehlerseite das halb ausgefüllte Formular.
  expect((await fetchPhoto(before[0]!.id)).status).toBe(503);
  state.broken = false;
  vi.stubEnv("FOTO_SCHLUESSEL", "");
  expect(await upload(jpeg())).toEqual({ error: "Fotos sind noch nicht eingerichtet. Das Rezept funktioniert auch ohne." });
  expect((await fetchPhoto(before[0]!.id)).status).toBe(503);
  vi.stubEnv("FOTO_SCHLUESSEL", Buffer.alloc(32, "test").toString("base64"));
  expect(await stored()).toEqual(before);
  // Ins Protokoll kommt weder das Bild noch die Person.
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(new RegExp(`${A}|JFIF`));
});

test("Herunterladen liefert das Foto lesbar, und ein vertauschtes bleibt verschlossen", async () => {
  await upload(jpeg());
  const photos = async () => ((await (await exportData()).json()) as { daten: { recipe_photos: { content: string; recipe_id: string; encrypted?: true }[] } }).daten.recipe_photos;
  expect(await photos()).toEqual([{ recipe_id: PORRIDGE, id: expect.any(String), created_at: expect.any(String), content: jpeg().toString("base64") }]);
  // Mit einer anderen Kennung in der Datenbank lässt es sich nicht öffnen.
  await state.db.query("update public.recipe_photos set id = $1", [OTHERS]);
  expect(await photos()).toMatchObject([{ encrypted: true }]);
  expect((await fetchPhoto(OTHERS)).status).toBe(503);
});
