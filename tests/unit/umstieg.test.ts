import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "vitest";
import { allMetrics } from "../../freigaben/messwerte";
import { createDatabase, queryAs } from "../support/supabase";

// Gruppen lösen die alten Freigaben ab (6.13). Erfundene Personen und Werte.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const PERSON_C = "00000000-0000-4000-8000-00000000000c";
const ENDED = "20270115000000_freigaben_entfallen";
const ACCESS = "20270116000000_zugang";
const ACCOUNT = "20270117000000_konto_loeschen"; // setzt den Zugang voraus
const PHOTOS = "20270123000000_rezeptfotos"; // danach dazugekommen, ergänzt „Herunterladen“ und „Löschen“
const LATER = ["20270124000000_challenges", "20270125000000_teilen", "20270126000000_laufstrecken", "20270127000000_garmin", "20270128000000_puls"]; // danach dazugekommen, ergänzen „Herunterladen“, die letzten drei auch „Löschen“
const read = (file: string) => readFileSync(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), "utf8");

let db: PGlite;
const as = async (person: string, sql: string) => (await queryAs(db, "authenticated", { sub: person, role: "authenticated", aal: "aal1" }, sql)).rows;
const definitions = async () => (await db.query("select pg_get_functiondef(oid) as text from pg_proc where proname in ('export_my_data', 'delete_my_data') order by proname")).rows;
/** Der Stand vorher: die alte Datei und was seither zu „Herunterladen“ und „Löschen“ dazukam. Den Zugang mit Einladungscode (6.14) gibt es dann noch nicht. */
const goBack = async () => {
  await db.exec("drop table public.invite_codes, public.consents; drop function public.redeem_invite_code(text), public.release_invite_code(text), public.limit_open_invite_codes()");
  await db.exec(read("20270109000000_freigaben"));
  for (const file of ["20270110000000_trainings", "20270111000000_trainingsplaene", "20270112000000_eigene_uebungen_startseite", "20270113000000_freunde", "20270114000000_gruppen"]) await db.exec(read(file).slice(read(file).lastIndexOf("do $do$")));
};
/** Der Schalter, mit dem die alte Regel fremde Tageswerte zeigte. Umlegen kann ihn jeder. */
const FOREIGN = "with s as materialized (select set_config('app.shared', 'on', true)) select value from s, public.daily_metrics where person_id <> public.current_person()";

beforeAll(async () => {
  db = await createDatabase();
  for (const [person, value] of [[PERSON_A, 1000], [PERSON_B, 2000]]) await db.query("insert into public.daily_metrics (person_id, day, metric, source, value, time_zone) values ($1, '2026-01-15', 'steps', 'apple', $2, 'Europe/Berlin')", [person, value]);
});
afterAll(() => db.close());

// Der Zugang muss da sein, bevor die App online geht, die alten Freigaben entfallen erst danach. Ein neues Projekt führt beide nach dem Datum aus. Das Ergebnis ist dasselbe.
test.each([["vorher", [ACCESS, ENDED, ACCOUNT]], ["nachher", [ENDED, ACCESS, ACCOUNT]], ["vorher und das Löschen von Konten auch", [ACCESS, ACCOUNT, ENDED]]])("bestehende Freigaben enden mit dem Umstieg, und kein Wert geht verloren, der Zugang kommt %s", async (_, files) => {
  const before = await definitions();
  await goBack();
  expect(await definitions()).not.toEqual(before);
  await as(PERSON_A, "insert into public.shares (metric) values ('steps')");
  expect(await as(PERSON_B, FOREIGN)).toEqual([{ value: 1000 }]); // Gegenprobe: Vorher war etwas zu sehen.

  for (const file of files) await db.exec(read(file));
  await db.exec(read(PHOTOS).slice(read(PHOTOS).lastIndexOf("do $do$")));
  for (const file of LATER) await db.exec(read(file).slice(read(file).lastIndexOf("do $do$")));
  expect(await as(PERSON_B, FOREIGN)).toEqual([]);
  await expect(as(PERSON_B, "select public.shared_values('2026-01-01', '2026-01-31')")).rejects.toThrow("does not exist");
  await expect(as(PERSON_A, "select * from public.shares")).rejects.toThrow("does not exist");
  expect((await db.query("select person_id, value from public.daily_metrics order by value")).rows).toEqual([{ person_id: PERSON_A, value: 1000 }, { person_id: PERSON_B, value: 2000 }]);
  expect(await definitions()).toEqual(before);
  await db.exec(read(ENDED)); // Noch einmal schadet nicht.
  expect(await definitions()).toEqual(before);
});

test("zwischen beiden Dateien nehmen „Herunterladen“ und „Löschen“ alte Freigaben und neuen Zugang mit", async () => {
  await goBack();
  await db.exec(read(ACCESS));
  for (const person of [PERSON_A, PERSON_C]) {
    await as(person, "insert into public.shares (metric) values ('steps')");
    await as(person, "insert into public.consents (version) values ('2027-01-01')");
    await as(person, `insert into public.invite_codes (code_hash) values ('${person.slice(-1).repeat(64)}')`);
  }
  const exported = async (person: string) => ((await as(person, "select public.export_my_data() as data")) as [{ data: Record<string, unknown[]> }])[0].data;
  expect(await exported(PERSON_C)).toMatchObject({ shares: [{ metric: "steps" }], consents: [{ version: "2027-01-01" }], invite_codes: [{ code_hash: "c".repeat(64) }] });
  await as(PERSON_C, "select public.delete_my_data()");
  expect(await exported(PERSON_C)).toMatchObject({ shares: [], consents: [], invite_codes: [] });

  await db.exec(read(ENDED));
  expect(await exported(PERSON_A)).toMatchObject({ daily_metrics: [{ value: 1000 }], consents: [{ version: "2027-01-01" }], invite_codes: [{ code_hash: "a".repeat(64) }] });
});

test.each([["export_my_data", "jsonb"], ["delete_my_data", "void"]])("fehlt in %s die Stelle zum Ergänzen, bricht die Datei für den Zugang ab, statt ihn auszulassen", async (name, returns) => {
  const before = (await definitions()) as { text: string }[];
  await db.exec(`create or replace function public.${name}() returns ${returns} language sql as 'select null::${returns}'`);
  await expect(db.exec(read(ACCESS).slice(read(ACCESS).lastIndexOf("do $do$")))).rejects.toThrow(`${name}: Stelle für invite_codes fehlt`);
  for (const { text } of before) await db.exec(text);
});

test("„Herunterladen“ und „Löschen“ laufen ohne die alte Tabelle", async () => {
  const [{ data }] = (await as(PERSON_A, "select public.export_my_data() as data")) as [{ data: Record<string, unknown> }];
  expect(data.daily_metrics).toMatchObject([{ value: 1000 }]);
  expect(data).not.toHaveProperty("shares");
  await as(PERSON_A, "select public.delete_my_data()");
  expect((await db.query("select person_id from public.daily_metrics")).rows).toEqual([{ person_id: PERSON_B }]);
});

test("App und Datenbank kennen dieselben Messwerte für Gruppen, in derselben Reihenfolge", async () => {
  const { rows } = await db.query<{ rule: string }>("select pg_get_constraintdef(oid) as rule from pg_constraint where contype = 'c' and conrelid = 'public.groups'::regclass and pg_get_constraintdef(oid) like '%metrics%'");
  expect(rows).toHaveLength(1);
  // Die Regel nennt jeden Messwert zweimal: einmal zum Vergleichen, einmal als Ergebnis.
  expect([...new Set([...rows[0]!.rule.matchAll(/'([a-z_]+)'::text/g)].map(([, name]) => name))]).toEqual(allMetrics);
});
