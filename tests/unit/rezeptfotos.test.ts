import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createDatabase, queryAs } from "../support/supabase";

// Die Datei zu U14: ein Foto je Rezept. Erfundene Personen und Inhalte, die Datenbank ist echtes Postgres.
const read = (name: string) => readFileSync(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const FILE = read("20270123000000_rezeptfotos");
const LIMITS = read("20270118000000_grenzen");
const [A, B] = ["a", "b"].map((end) => `00000000-0000-4000-8000-00000000000${end}`) as [string, string];
const id = (n: number) => `00000000-0000-4000-8000-1${String(n).padStart(11, "0")}`;
const [PORRIDGE, SOUP, OTHERS] = [id(1), id(2), id(3)] as [string, string, string];
const FULL = { code: "HT003" };

let db: PGlite;
const as = (person: string, sql: string, params: unknown[] = []) => queryAs(db, "authenticated", { sub: person, role: "authenticated", aal: "aal1" }, sql, params);
const save = async (person: string, recipe: string, photo: string, content = "x") =>
  ((await as(person, "select public.save_recipe_photo($1, $2, $3) as done", [recipe, photo, content])).rows[0] as { done: boolean }).done;
const photos = async () => (await db.query<{ recipe_id: string; id: string; person_id: string; content: string }>("select recipe_id, id, person_id, content from public.recipe_photos order by recipe_id")).rows;
const functions = async () => (await db.query("select proname, pg_get_functiondef(oid) as text from pg_proc where proname in ('limit_photos', 'export_my_data', 'delete_my_data', 'save_recipe_photo') order by 1")).rows;
/** Füllt `count` Fotos beim Gewicht mit je `size` Zeichen. */
const weigh = async (person: string, count: number, size: number, first = 100) => {
  for (let n = 0; n < count; n++) await as(person, "insert into public.weight_photos (id, content) values ($1, repeat('A', $2::int))", [id(first + n), size]);
};

beforeAll(async () => void (db = await createDatabase()));
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("truncate public.recipes, public.recipe_items, public.recipe_photos, public.weight_photos");
  await db.query("insert into public.recipes (id, person_id, name) values ($1, $4, 'Porridge'), ($2, $4, 'Suppe'), ($3, $5, 'Fremdes')", [PORRIDGE, SOUP, OTHERS, A, B]);
});

test("ein neues Foto ersetzt das alte, doppelt gesendet bleibt es eins, und mit dem Rezept verschwindet es", async () => {
  expect(await save(A, PORRIDGE, id(10), "erstes")).toBe(true);
  expect(await save(A, PORRIDGE, id(11), "zweites")).toBe(true);
  expect(await save(A, PORRIDGE, id(11), "zweites")).toBe(true);
  expect(await photos()).toEqual([{ recipe_id: PORRIDGE, id: id(11), person_id: A, content: "zweites" }]);
  await as(A, "update public.recipes set name = 'Neuer Name' where id = $1", [PORRIDGE]);
  expect(await photos()).toHaveLength(1);
  await as(A, "delete from public.recipes where id = $1", [PORRIDGE]);
  expect(await photos()).toEqual([]);
});

test("ein fremdes Rezept ist wie keines: speichern, lesen, ersetzen und löschen trifft es nie", async () => {
  await save(B, OTHERS, id(20), "fremd");
  const before = await photos();
  expect(await save(A, OTHERS, id(21))).toBe(false);
  expect(await save(A, id(99), id(21))).toBe(false);
  expect((await as(A, "select * from public.recipe_photos")).rows).toEqual([]);
  expect((await as(A, "delete from public.recipe_photos returning id")).rows).toEqual([]);
  // Auch an der Funktion vorbei: Weder ein fremdes Rezept noch eine fremde Person lässt sich angeben, und ändern lässt sich nichts.
  // Der Fehler ist derselbe, ob das fremde Rezept ein Foto hat, keins hat oder gar nicht existiert.
  const sneak = (recipe: string) => as(A, "insert into public.recipe_photos (recipe_id, id, content) values ($1, $2, 'x')", [recipe, id(21)]);
  await expect(sneak(OTHERS)).rejects.toMatchObject({ code: "23503" });
  await expect(sneak(id(99))).rejects.toMatchObject({ code: "23503" });
  await db.query("delete from public.recipe_photos");
  await expect(sneak(OTHERS)).rejects.toMatchObject({ code: "23503" });
  await expect(as(A, "insert into public.recipe_photos (recipe_id, id, content, person_id) values ($1, $2, 'x', $3)", [OTHERS, id(21), B])).rejects.toThrow("permission denied");
  await save(B, OTHERS, id(20), "fremd");
  await expect(as(A, "update public.recipe_photos set content = 'x'")).rejects.toThrow("permission denied");
  expect(await photos()).toEqual(before);
});

test("scheitert das neue Foto, bleibt das alte", async () => {
  await save(B, OTHERS, id(20));
  await save(A, PORRIDGE, id(10), "altes");
  await expect(save(A, PORRIDGE, id(20))).rejects.toMatchObject({ code: "23505" }); // Diese Kennung hat schon jemand.
  await expect(save(A, PORRIDGE, id(11), "")).rejects.toMatchObject({ code: "23514" });
  await expect(save(A, PORRIDGE, id(11), "A".repeat(1_250_001))).rejects.toMatchObject({ code: "23514" });
  expect((await photos()).find(({ person_id }) => person_id === A)).toMatchObject({ id: id(10), content: "altes" });
});

test("Gewichts- und Rezeptfotos teilen sich 20 MB, in beide Richtungen und je Konto", async () => {
  await save(A, PORRIDGE, id(10), "A".repeat(1_000_000));
  await weigh(A, 6, 3_000_000);
  await expect(save(A, SOUP, id(11), "A".repeat(1_000_001))).rejects.toMatchObject(FULL);
  await expect(weigh(A, 1, 1_000_001, 200)).rejects.toMatchObject(FULL);
  expect(await save(A, SOUP, id(11), "A".repeat(1_000_000))).toBe(true); // genau voll
  await expect(weigh(A, 1, 1, 200)).rejects.toMatchObject(FULL);
  // Voll heißt nicht gesperrt: Tauschen geht, denn das alte zählt nicht mehr. Ist das neue zu groß, bleibt das alte.
  expect(await save(A, SOUP, id(12), "B".repeat(1_000_000))).toBe(true);
  await expect(save(A, SOUP, id(13), "C".repeat(1_000_001))).rejects.toMatchObject(FULL);
  expect((await photos()).map((photo) => photo.id)).toEqual([id(10), id(12)]);
  expect(await save(B, OTHERS, id(20), "A".repeat(1_000_000))).toBe(true);
  // Entfernen macht für beide Arten Platz.
  await as(A, "delete from public.recipe_photos where id = $1", [id(12)]);
  await weigh(A, 1, 1_000_000, 200);
});

test("beim Zurückspielen einer Sicherung gilt die Grenze nicht", async () => {
  await weigh(A, 6, 3_000_000);
  await weigh(A, 1, 2_000_000, 200);
  await queryAs(db, "service_role", {}, "insert into public.recipe_photos (person_id, recipe_id, id, content) values ($1, $2, $3, repeat('A', 1000000))", [A, PORRIDGE, id(10)]);
  expect(await photos()).toHaveLength(1);
});

test("gesperrt wird vor dem Zählen, und beide Fotoarten warten an derselben Sperre", async () => {
  // Die Testdatenbank kennt nur eine Verbindung, deshalb hier nur der Quelltext.
  const { rows } = await db.query<{ prosrc: string }>("select prosrc from pg_proc where proname = 'limit_photos'");
  expect(rows[0]!.prosrc).toMatch(/pg_advisory_xact_lock\(hashtextextended\('weight_photos ' \|\| new\.person_id, 0\)\);\s+if \(select sum\(size\)[\s\S]+weight_photos[\s\S]+recipe_photos/);
  const { rows: tables } = await db.query("select tgrelid::regclass::text as name from pg_trigger where tgname = 'limit_photos' order by 1");
  expect(tables).toEqual([{ name: "recipe_photos" }, { name: "weight_photos" }]);
});

test("erst das Rezept, dann das Foto: Speichern und Löschen sperren in derselben Reihenfolge und warten nie gegenseitig", async () => {
  await save(A, PORRIDGE, id(10));
  // Kurz bevor ein Foto verschwindet, bricht ein Trigger ab und nennt, ob das Rezept schon gesperrt oder weg ist. In xmax steht, wer eine Zeile zuletzt gesperrt hat.
  const before = (sql: string) => db.transaction(async (tx) => {
    await tx.exec(`create function public.look() returns trigger language plpgsql security definer as $$ begin
        raise exception 'frei: %', (select count(*) from public.recipes where id = '${PORRIDGE}' and xmax = 0);
      end $$;
      create trigger look before delete on public.recipe_photos for each statement execute function public.look();`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A, role: "authenticated" })]);
    await tx.exec(`set local role authenticated; ${sql}`);
  });
  await db.query("update public.recipes set name = name"); // setzt xmax zurück
  await expect(before(`select public.save_recipe_photo('${PORRIDGE}', '${id(11)}', 'x')`)).rejects.toThrow("frei: 0");
  await db.query("update public.recipes set name = name");
  await expect(before("select public.delete_my_data()")).rejects.toThrow("frei: 0");
  const { rows } = await db.query("select prosrc ~ 'delete from public\\.recipes .*delete from public\\.recipe_photos ' as sorted from pg_proc where proname = 'delete_my_data'");
  expect(rows).toEqual([{ sorted: true }]);
});

test("Herunterladen und Löschen kennen die eigenen Fotos und nur die", async () => {
  await save(A, PORRIDGE, id(10), "eigenes");
  await save(B, OTHERS, id(20), "fremd");
  const { rows } = await as(A, "select public.export_my_data() -> 'recipe_photos' as photos");
  expect(rows).toEqual([{ photos: [{ recipe_id: PORRIDGE, id: id(10), content: "eigenes", created_at: expect.any(String) }] }]);
  await as(A, "select public.delete_my_data()");
  expect((await photos()).map(({ person_id }) => person_id)).toEqual([B]);
});

test("die Datei lässt sich wiederholen, ändert dabei nichts und behält die Fotos", async () => {
  await save(A, PORRIDGE, id(10));
  const before = await functions();
  for (let n = 0; n < 2; n++) await db.exec(FILE);
  expect(await functions()).toEqual(before);
  expect(await photos()).toHaveLength(1);
  // Wer die Grenzen noch einmal ausführt, setzt das Zählen zurück. Danach stellt diese Datei es wieder her.
  await db.exec(LIMITS);
  expect(await functions()).not.toEqual(before);
  await db.exec(FILE);
  expect(await functions()).toEqual(before);
});

test("ohne die Datei davor bricht sie ab", async () => {
  await db.exec("alter function public.limit_photos() rename to weg");
  try {
    await expect(db.exec(FILE)).rejects.toThrow("Zuerst 20270118000000_grenzen.sql ausführen");
  } finally {
    await db.exec("alter function public.weg() rename to limit_photos");
  }
});
