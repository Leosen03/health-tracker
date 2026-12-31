import type { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { restingRate } from "../../training/kalorien";
import { createDatabase, queryAs } from "../support/supabase";

// Erfundene Personen, Schlüssel und Werte, nur für diese Tests.
const [A, B] = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"];
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const points = (count: number, beats = 120) => Array.from({ length: count }, (_, index) => [index * 5, beats]);

/** Der Ruheumsatz dieser Stunde, mit dem Gewicht vor dem Training und nicht mit dem neuesten. */
const REST = Math.round(60 * restingRate({ weight: 80, height: 180, age: 30 }));

let db: PGlite;
beforeAll(async () => { db = await createDatabase(); });
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("truncate workout_pulse, workout_routes, workouts, ingest_keys, weight_entries, weight_profile");
  for (const person of [A, B]) {
    await db.query("insert into ingest_keys (key_hash, person_id) values ($1, $2)", [hash(person), person]);
    await db.query("insert into workouts (id, person_id, started_at, time_zone, seconds, name, program, goal, kcal, sets) values ($1, $1, '2026-01-15T17:00:00Z', 'Europe/Berlin', 3600, 'Oberkörper A', 'gym', 'build', 310, $2)", [person, JSON.stringify([{ exercise: "bankdruecken", set: 1, reps: 8 }])]);
    await db.query("insert into weight_entries (person_id, day, weight) values ($1, '2026-01-10', 80), ($1, '2026-02-20', 120)", [person]);
    await db.query("insert into weight_profile (person_id, height, age, goal) values ($1, 180, 30, 75)", [person]);
  }
});

const save = async (pulse: object[], kcal: object[] = [], key = hash(A)) =>
  (await queryAs(db, "service_role", null, "select save_workout_pulse(p_key_hash => $1, p_pulse => $2, p_kcal => $3) as saved", [key, JSON.stringify(pulse), JSON.stringify(kcal)])).rows[0];
const rows = async () => (await db.query("select workout_id, person_id, highest, jsonb_array_length(points) as points, kcal from workout_pulse order by workout_id")).rows;
const kcal = async () => (await db.query<{ kcal: number }>("select kcal from workouts order by id")).rows.map((row) => row.kcal);

test("speichert den Puls zum eigenen Training, eine lückenhafte Übertragung ersetzt keine vollere", async () => {
  expect(await save([{ workout_id: A, highest: 150, points: points(50) }])).toEqual({ saved: true });
  await save([{ workout_id: A, highest: 140, points: points(20) }]);
  expect(await rows()).toEqual([{ workout_id: A, person_id: A, highest: 150, points: 50, kcal: null }]);
  await save([{ workout_id: A, highest: 160, points: points(60) }]);
  expect(await rows()).toMatchObject([{ highest: 160, points: 60 }]);
});

test("gemessene Kalorien ersetzen die geschätzten nur, wenn es einen Puls gibt", async () => {
  await save([], [{ workout_id: A, kcal: 402 }]);
  expect(await kcal()).toEqual([310, 310]);
  await save([{ workout_id: A, highest: 150, points: points(50) }], [{ workout_id: A, kcal: 402 }]);
  await save([], [{ workout_id: A, kcal: 402 }]);
  expect(await kcal()).toEqual([402 + REST, 310]);
  expect(await rows()).toMatchObject([{ kcal: 402 + REST }]);
  // Ohne Größe und Alter rechnet auch die Schätzung nur mit dem Gewicht, ganz ohne Gewicht bleibt alles, wie es ist.
  await db.exec("delete from weight_profile");
  await save([], [{ workout_id: A, kcal: 402 }]);
  expect(await kcal()).toEqual([482, 310]);
  await db.exec("delete from weight_entries");
  await save([], [{ workout_id: A, kcal: 100 }]);
  expect(await kcal()).toEqual([482, 310]);
});

test("Trainings mit Strecke bleiben außen vor, ihre Dauer zählt ohne Pausen", async () => {
  await db.query("insert into workout_routes (workout_id, person_id, points) values ($1, $1, $2)", [A, JSON.stringify([[0, 0, 0, 0], [30, 40, 50, 15]])]);
  await db.query("insert into workout_pulse (workout_id, person_id, highest, points) values ($1, $1, 180, $2)", [A, JSON.stringify(points(50))]);
  await save([{ workout_id: A, highest: 130, points: points(60) }], [{ workout_id: A, kcal: 300 }]);
  expect(await rows()).toMatchObject([{ highest: 180, points: 50, kcal: null }]);
  expect(await kcal()).toEqual([310, 310]);
});

test("mit dem eigenen Schlüssel lässt sich am Training des anderen nichts ändern", async () => {
  await save([{ workout_id: B, highest: 150, points: points(50) }], [{ workout_id: B, kcal: 1 }]);
  expect(await rows()).toEqual([]);
  await save([{ workout_id: B, highest: 150, points: points(50) }], [], hash(B));
  await save([], [{ workout_id: B, kcal: 1 }]);
  expect(await kcal()).toEqual([310, 310]);
  expect(await save([], [], hash("gibt es nicht"))).toEqual({ saved: false });
});

test("eine angemeldete Person sieht nur eigene Werte, darf anlegen, aber keine Kalorien und nichts Fremdes", async () => {
  await save([{ workout_id: B, highest: 150, points: points(50) }], [], hash(B));
  const claims = { sub: A, role: "authenticated", app_metadata: { person_id: A } };
  const as = (sql: string, params: unknown[] = []) => queryAs(db, "authenticated", claims, sql, params);
  expect((await as("select * from workout_pulse")).rows).toEqual([]);
  await expect(as("insert into workout_pulse (workout_id, highest, points, kcal) values ($1, 150, $2, 300)", [A, JSON.stringify(points(10))])).rejects.toThrow("permission denied");
  await db.query("delete from workout_pulse");
  await expect(as("insert into workout_pulse (workout_id, highest, points) values ($1, 150, $2)", [B, JSON.stringify(points(10))])).rejects.toThrow("workout_pulse_workout_id_person_id_fkey");
  await expect(as("update workout_pulse set highest = 1")).rejects.toThrow("permission denied");
  for (const wrong of ["[]", '"x"', JSON.stringify(points(301))]) await expect(as("insert into workout_pulse (workout_id, highest, points) values ($1, 150, $2)", [A, wrong])).rejects.toThrow("workout_pulse_points_check");
});

test("mit dem Training verschwindet sein Puls", async () => {
  await save([{ workout_id: A, highest: 150, points: points(50) }]);
  await db.query("delete from workouts where id = $1", [A]);
  expect(await rows()).toEqual([]);
});

// So steht es in den beiden echten Datenbanken: Der Puls war zuerst da, Garmin (1.11) kommt danach.
test("läuft Garmin erst nach dem Puls, nehmen Herunterladen und Löschen trotzdem beides mit", async () => {
  const definitions = async () => (await db.query<{ text: string }>("select pg_get_functiondef(oid) as text from pg_proc where proname in ('delete_my_data', 'export_my_data') order by proname")).rows.map((row) => row.text);
  await db.exec("drop table garmin_connections; drop function connect_garmin(text, text), take_garmin_connections(uuid, timestamptz), save_garmin(uuid, jsonb, text)");
  for (const text of await definitions()) {
    await db.exec(text
      .replace(/ {4}'garmin_connections', [\s\S]*? from public\.garmin_connections t\),\n/, "")
      .replace(/ {2}perform pg_advisory_xact_lock\(hashtextextended\('garmin_connections [^\n]*\n {2}delete from public\.garmin_connections [^\n]*\n/, ""));
  }
  for (const text of await definitions()) {
    expect(text).not.toContain("garmin_connections");
    expect(text).toContain("workout_pulse");
  }

  await db.exec(readFileSync(new URL("../../supabase/migrations/20270127000000_garmin.sql", import.meta.url), "utf8"));
  await save([{ workout_id: A, highest: 150, points: points(50) }, { workout_id: B, highest: 150, points: points(50) }]);
  await save([{ workout_id: B, highest: 150, points: points(50) }], [], hash(B));
  const as = async (sql: string) => (await queryAs(db, "authenticated", { sub: A, role: "authenticated", aal: "aal1" }, sql)).rows;
  await as(`select connect_garmin('${"A".repeat(40)}', 'Europe/Berlin')`);
  const [{ data }] = await as("select export_my_data() as data") as [{ data: Record<string, unknown[]> }];
  expect(data).toMatchObject({ workout_pulse: [{ workout_id: A }], garmin_connections: [{ time_zone: "Europe/Berlin" }] });
  await as("select delete_my_data()");
  expect(await rows()).toMatchObject([{ workout_id: B }]);
  expect((await db.query("select 1 from garmin_connections")).rows).toEqual([]);
});
