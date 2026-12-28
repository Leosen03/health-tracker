import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createDatabase } from "../support/supabase";

// Die Datei zu 6.15 selbst: Was passiert, wenn sie auf etwas Unerwartetes trifft? Was sie bewirkt, prüft zugriffsrechte.test.ts. Erfundene Personen und Werte.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const NOBODY = "00000000-0000-4000-8000-0000000000ff"; // hat kein Konto
const read = (file: string) => readFileSync(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), "utf8");
const FILE = read("20270117000000_konto_loeschen");

let db: PGlite;
let after: unknown;
const rows = async (sql: string) => (await db.query(sql)).rows;
/** Alles, was die Datei ändern kann: was am Konto hängt, und jede Funktion samt Rechten. */
const state = async () => [
  await rows("select conrelid::regclass::text as name, pg_get_constraintdef(oid) as rule from pg_constraint where connamespace = 'public'::regnamespace and confrelid = 'auth.users'::regclass order by 1"),
  await rows("select oid::regprocedure::text as name, pg_get_functiondef(oid) as text, proacl::text as rights from pg_proc where pronamespace = 'public'::regnamespace order by 1"),
];
const values = () => rows("select person_id, value from public.daily_metrics order by value");

/** Der Stand vor der Datei. */
beforeEach(async () => {
  db = await createDatabase();
  after = await state();
  await db.exec(`do $$ declare v_rule record; begin
      for v_rule in select conrelid::regclass as name, conname from pg_constraint where connamespace = 'public'::regnamespace and confrelid = 'auth.users'::regclass loop
        execute format('alter table %s drop constraint %I', v_rule.name, v_rule.conname);
      end loop;
    end $$;
    drop function public.delete_my_account();
    ${read("20261224000000_anmeldung_ohne_code")}`);
  await db.query("insert into public.daily_metrics (person_id, day, metric, source, value, time_zone) values ($1, '2026-01-15', 'steps', 'apple', 1000, 'Europe/Berlin')", [PERSON_A]);
});
afterEach(() => db.close());

test("sie lässt sich wiederholen, und gespeicherte Werte bleiben", async () => {
  expect(await state()).not.toEqual(after); // Gegenprobe: Vorher war es anders.
  for (let n = 0; n < 2; n++) {
    await db.exec(FILE);
    expect(await state()).toEqual(after);
  }
  expect(await values()).toEqual([{ person_id: PERSON_A, value: 1000 }]);
});

test("gehören Zeilen zu keinem Konto, bricht sie ab, nennt alle Tabellen und löscht nichts", async () => {
  await db.query("insert into public.daily_metrics (person_id, day, metric, source, value, time_zone) values ($1, '2026-01-15', 'steps', 'apple', 2000, 'Europe/Berlin')", [NOBODY]);
  await db.query("insert into public.sync_runs (person_id, accepted_count, rejected_count) values ($1, 1, 0)", [NOBODY]);
  const before = await state();
  const error = await db.exec(FILE).then(() => null, (reason: Error) => reason);
  expect(error).toMatchObject({ message: "Zeilen ohne Konto in: daily_metrics, sync_runs" });
  expect(JSON.stringify(error)).not.toContain(NOBODY);
  expect(await state()).toEqual(before);
  expect(await values()).toEqual([{ person_id: PERSON_A, value: 1000 }, { person_id: NOBODY, value: 2000 }]);

  for (const table of ["daily_metrics", "sync_runs"]) await db.query(`delete from public.${table} where person_id = $1`, [NOBODY]);
  await db.exec(FILE);
  expect(await state()).toEqual(after);
});

test.each([
  ["der Zugang mit Einladungscode", "public.consents", "Zuerst 20270116000000_zugang.sql ausführen"],
  ["eine Tabelle der Anmeldung", "auth.flow_state", 'relation "auth.flow_state" does not exist'],
])("fehlt %s, ändert sie nichts", async (_, table, message) => {
  await db.exec(`alter table ${table} rename to weg`);
  const before = await state();
  await expect(db.exec(FILE)).rejects.toThrow(message);
  expect(await state()).toEqual(before);
});

// Sonst sähe current_person() kein einziges Konto, und niemand käme mehr an die eigenen Werte.
test.each([
  ["darf sie nicht lesen", ""],
  ["darf dort nichts löschen", "grant select on all tables in schema auth to other; alter role other bypassrls"],
  ["sieht dort keine Zeilen", "grant select, delete on all tables in schema auth to other"],
])("die Rolle kommt nicht an die Konten: %s", async (_, rights) => {
  await db.exec(`create role other; grant usage on schema auth to other; ${rights}`);
  const before = await state();
  await db.exec("set role other");
  await expect(db.exec(FILE)).rejects.toThrow("Kein Recht zum Löschen in auth.users");
  await db.exec("reset role; drop owned by other; drop role other");
  expect(await state()).toEqual(before);
});
