import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { addAccounts, createDatabase, queryAs } from "../support/supabase";

// Aufgabe 1.11: die Verbindung mit Garmin. Erfundene Personen, Schlüssel und Werte, die Datenbank ist echtes Postgres.
const [A, B, C] = ["a", "b", "c"].map((end) => `00000000-0000-4000-8000-00000000000${end}`) as [string, string, string];
const ZONE = "Europe/Berlin";
const DAY = "2026-01-15";
// In dieser Nacht wird aus 3:00 Uhr wieder 2:00 Uhr. Gewartet wird trotzdem die wirkliche Zeit.
const NOW = "2026-10-25T00:45:00Z";
/** Base64, wie es der Server nach dem Verschlüsseln schickt. */
const key = (text: string) => Buffer.from(`erfundener verschlüsselter Schlüssel ${text}`).toString("base64");

type Row = Record<string, unknown>;
type Taken = { id: string; person: string; encryptedKey: string; timeZone: string; incomplete: boolean };

let db: PGlite;
const as = async (person: string | null, sql: string, params: unknown[] = []) =>
  (await queryAs(db, "authenticated", { ...(person && { sub: person }), role: "authenticated", aal: "aal1" }, sql, params)).rows as Row[];
const asServer = async (sql: string, params: unknown[] = []) => (await queryAs(db, "service_role", null, sql, params)).rows as Row[];
const connect = (person: string | null, encrypted: string | null = key("1"), zone: string | null = ZONE) => as(person, "select public.connect_garmin($1, $2)", [encrypted, zone]);
const disconnect = (person: string) => as(person, "delete from public.garmin_connections");
const take = async (person: string | null = null, now = NOW) => (await asServer("select public.take_garmin_connections($1, $2) as list", [person, now]))[0]!.list as Taken[];
const save = async (connection: string, metrics: object[], error: string | null = null) =>
  (await asServer("select public.save_garmin($1, $2, $3) as saved", [connection, JSON.stringify(metrics), error]))[0]!.saved;
const connections = async () => (await db.query<Row>("select * from public.garmin_connections order by person_id")).rows;
const metrics = async () => (await db.query<Row>("select * from public.daily_metrics order by person_id, day, metric, source")).rows;

const metric = (name: unknown, value: unknown, day: unknown = DAY) => ({ day, metric: name, value });
const ALL = [metric("steps", 8240), metric("resting_hr", 54), metric("hrv_garmin", 58.5), metric("sleep_minutes", 420)];
/** Verbindet und holt die Verbindung wie der Server vor einem Abruf. */
const start = async (person: string, encrypted?: string) => {
  await connect(person, encrypted);
  return (await take(person))[0]!.id;
};

beforeAll(async () => void (db = await createDatabase()));
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("truncate public.garmin_connections, public.daily_metrics, public.health_values, public.sync_runs");
  await addAccounts(db, [A, B, C]); // Manche Tests löschen eins.
});

describe("verbinden", () => {
  test("gehört der angemeldeten Person und beginnt ohne Stand", async () => {
    await connect(A);
    expect(await connections()).toEqual([
      { person_id: A, id: expect.any(String), encrypted_key: key("1"), time_zone: ZONE, connected_at: expect.any(Date), last_try_at: null, last_success_at: null, error: null },
    ]);
  });

  test("neu verbinden ersetzt alles: neue Kennung, neuer Schlüssel, leerer Stand, und die des anderen bleibt", async () => {
    await connect(B);
    const old = await start(A);
    await save(old, ALL);
    await save(old, [], "KEY_REJECTED");
    const before = await connections();
    expect(before[0]).toMatchObject({ last_try_at: expect.any(Date), last_success_at: expect.any(Date), error: "KEY_REJECTED" });
    await connect(A, key("2"), "Europe/London");
    const [own, other] = await connections();
    expect(own).toMatchObject({ person_id: A, encrypted_key: key("2"), time_zone: "Europe/London", last_try_at: null, last_success_at: null, error: null });
    expect(own!.id).not.toBe(old);
    expect(other).toEqual(before[1]);
    // Eine Kennung gehört nie zu zwei Verbindungen, sonst landeten Werte bei der falschen Person.
    await expect(db.query("update public.garmin_connections set id = $1 where person_id = $2", [own!.id, B])).rejects.toMatchObject({ code: "23505" });
  });

  test("ohne Konto wird nichts angelegt", async () => {
    for (const person of [null, "00000000-0000-4000-8000-0000000000ff"]) await expect(connect(person)).rejects.toMatchObject({ code: "42501" });
    expect(await connections()).toEqual([]);
  });

  test.each<[string, string | null, string | null]>([
    ["kein Schlüssel", null, ZONE], ["leerer Schlüssel", "", ZONE], ["zu kurz für etwas Verschlüsseltes", "A".repeat(39), ZONE], ["zu langer Schlüssel", "A".repeat(4001), ZONE],
    ["Schlüssel mit fremden Zeichen", `${"A".repeat(40)}-_`, ZONE], ["Schlüssel mit Leerzeichen", `${"A".repeat(40)} A`, ZONE], ["Schlüssel mit Zeilenumbruch am Ende", `${"A".repeat(40)}\n`, ZONE],
    ["Gleichheitszeichen mittendrin", `${"A".repeat(40)}=A`, ZONE], ["keine Zeitzone", key("2"), null], ["leere Zeitzone", key("2"), ""], ["unbekannte Zeitzone", key("2"), "Mars/Olympus"],
    ["zu lange Zeitzone", key("2"), "x".repeat(65)],
  ])("%s scheitert, und die bisherige Verbindung bleibt", async (_, encrypted, zone) => {
    await connect(A);
    const before = await connections();
    const error = await connect(A, encrypted, zone).then(() => null, (reason: { code: string; detail?: string }) => reason);
    expect(error?.code).toMatch(/^(23502|23514|22023)$/);
    expect(error?.detail ?? "").toBe(""); // Sonst stünde die ganze Zeile im Protokoll.
    expect(await connections()).toEqual(before);
  });

  test("von 40 bis 4000 Zeichen geht, auch mit Auffüllzeichen am Ende", async () => {
    for (const encrypted of [`${"A".repeat(38)}==`, "A+/z".repeat(1000)]) {
      await connect(A, encrypted);
      expect((await connections())[0]).toMatchObject({ encrypted_key: encrypted });
    }
  });
});

describe("wer was darf", () => {
  beforeEach(async () => {
    for (const person of [A, B]) await connect(person);
  });

  test.each([
    "select encrypted_key from public.garmin_connections", "select * from public.garmin_connections", "select to_jsonb(t) from public.garmin_connections t",
    // Auch nicht Zeichen für Zeichen erraten.
    "select id from public.garmin_connections where encrypted_key like 'Z%'", "select id from public.garmin_connections order by encrypted_key",
    "delete from public.garmin_connections returning encrypted_key", "delete from public.garmin_connections where encrypted_key like 'Z%'",
  ])("den eigenen Schlüssel liest auch die Person selbst nicht zurück: %s", async (sql) => {
    const before = await connections();
    await expect(as(A, sql)).rejects.toThrow("permission denied");
    expect(await connections()).toEqual(before);
  });

  test("lesbar ist der Stand der eigenen Verbindung, sonst keine Zeile", async () => {
    const { encrypted_key, ...own } = (await connections())[0]!;
    expect(encrypted_key).toBe(key("1"));
    const read = "select id, person_id, time_zone, connected_at, last_try_at, last_success_at, error from public.garmin_connections";
    expect(await as(A, read)).toEqual([own]);
    expect(await as(A, `${read} where person_id = $1`, [B])).toEqual([]);
    expect(await as(null, read)).toEqual([]);
  });

  test("Trennen trifft nur die eigene, auch ohne Einschränkung im Befehl", async () => {
    const [, other] = await connections();
    expect(await as(A, "delete from public.garmin_connections where person_id = $1 returning id", [B])).toEqual([]);
    await as(A, "delete from public.garmin_connections");
    expect(await connections()).toEqual([other]);
  });

  test("Kennung, Person und Stand setzt nur der Server, weder beim Anlegen noch später", async () => {
    const before = await connections();
    // C hat noch keine Verbindung, daran scheitert es also nicht.
    for (const [column, value] of Object.entries({ id: C, person_id: C, connected_at: NOW, last_try_at: NOW, last_success_at: NOW, error: "UNAVAILABLE" })) {
      await expect(as(C, `insert into public.garmin_connections (encrypted_key, time_zone, ${column}) values ($1, $2, $3)`, [key("1"), ZONE, value]), column).rejects.toThrow("permission denied");
    }
    for (const change of ["id = gen_random_uuid()", `person_id = '${A}'`, `encrypted_key = '${key("2")}'`, "time_zone = 'Europe/London'", "connected_at = now()", "last_try_at = null", "last_success_at = now()", "error = null"]) {
      await expect(as(A, `update public.garmin_connections set ${change}`), change).rejects.toThrow("permission denied");
    }
    expect(await connections()).toEqual(before);
  });

  const functions = { connect_garmin: `'${key("2")}', '${ZONE}'`, take_garmin_connections: "", save_garmin: `'${A}', '[]'` };
  test.each([
    ["ohne Anmeldung keine einzige", "anon", null, Object.keys(functions)],
    ["mit Konto keine des Servers", "authenticated", { sub: A, role: "authenticated" }, ["take_garmin_connections", "save_garmin"]],
    ["mit dem Schlüssel des Servers kein Verbinden", "service_role", null, ["connect_garmin"]],
  ] as const)("Funktionen: %s", async (_, role, claims, closed) => {
    const before = await connections();
    for (const name of closed) {
      await expect(queryAs(db, role, claims, `select public.${name}(${functions[name as keyof typeof functions]})`), name).rejects.toThrow(`permission denied for function ${name}`);
    }
    expect(await connections()).toEqual(before);
  });

  test("ohne Anmeldung geht auch an der Tabelle nichts", async () => {
    for (const sql of ["select id from public.garmin_connections", "delete from public.garmin_connections", "update public.garmin_connections set error = null", `insert into public.garmin_connections (encrypted_key, time_zone) values ('${key("1")}', '${ZONE}')`]) {
      await expect(queryAs(db, "anon", null, sql), sql).rejects.toThrow("permission denied");
    }
  });

  test("der Server legt nichts an, trennt nicht und tauscht weder Schlüssel noch Person", async () => {
    for (const sql of [`insert into public.garmin_connections (person_id, encrypted_key, time_zone) values ('${C}', '${key("1")}', '${ZONE}')`, "delete from public.garmin_connections", `update public.garmin_connections set encrypted_key = '${key("2")}'`, `update public.garmin_connections set person_id = '${C}'`]) {
      await expect(asServer(sql), sql).rejects.toThrow("permission denied");
    }
  });
});

describe("den Versuch vergeben", () => {
  const LATER = "2026-10-25T01:15:00Z";
  const people = (list: Taken[]) => list.map(({ person }) => person).sort();

  test("nennt Kennung, Person, Schlüssel und Zeitzone und vermerkt den Versuch", async () => {
    await connect(A);
    const [{ id }] = (await connections()) as [Row];
    expect(await take()).toEqual([{ id, person: A, encryptedKey: key("1"), timeZone: ZONE, incomplete: true }]);
    expect(await connections()).toMatchObject([{ id, last_try_at: new Date(NOW), last_success_at: null, error: null }]);
  });

  test("nur einmal, und erst nach 30 Minuten wieder", async () => {
    await connect(A);
    expect(people(await take())).toEqual([A]);
    for (const now of [NOW, "2026-10-25T01:14:59Z"]) expect(await take(null, now)).toEqual([]);
    expect(people(await take(null, LATER))).toEqual([A]);
    expect(await take(A, LATER)).toEqual([]);
  });

  test("mit Person nur diese, ohne Person alle, die an der Reihe sind", async () => {
    for (const person of [A, B]) await connect(person);
    expect(people(await take(A))).toEqual([A]);
    expect((await connections())[1]).toMatchObject({ person_id: B, last_try_at: null });
    expect(await take(C)).toEqual([]);
    expect(people(await take())).toEqual([B]); // A war gerade erst dran.
    expect(people(await take(null, LATER))).toEqual([A, B]);
  });

  test("ohne Angaben gilt es für alle und ab jetzt, so ruft es der tägliche Lauf auf", async () => {
    await connect(A);
    const call = async () => (await asServer("select public.take_garmin_connections() as list"))[0]!.list as Taken[];
    expect(people(await call())).toEqual([A]);
    expect(await call()).toEqual([]);
  });

  test("wer neu verbindet, kommt sofort wieder an die Reihe", async () => {
    const old = await start(A);
    await connect(A, key("2"));
    const [again] = await take(A);
    expect(again).toMatchObject({ person: A, encryptedKey: key("2") });
    expect(again!.id).not.toBe(old);
  });
});

describe("speichern", () => {
  const values = async () => (await metrics()).map(({ metric: name, value }) => [name, value]);

  test("Person und Zeitzone kommen aus der Verbindung, die Quelle ist immer Garmin", async () => {
    await connect(B);
    await connect(A, key("1"), "Europe/London");
    const [taken] = await take(A);
    expect(await save(taken!.id, ALL)).toBe(true);
    expect(await metrics()).toEqual([["hrv_garmin", 58.5], ["resting_hr", 54], ["sleep_minutes", 420], ["steps", 8240]].map(([name, value]) => ({
      person_id: A, day: DAY, metric: name, source: "garmin", value, time_zone: "Europe/London", updated_at: expect.any(Date),
    })));
    const [own, other] = await connections();
    expect(own).toMatchObject({ last_success_at: expect.any(Date), error: null });
    expect(other).toMatchObject({ person_id: B, last_success_at: null });
    // Die Liste der Übertragungen gehört dem Kurzbefehl.
    expect((await db.query("select from public.sync_runs")).rows).toEqual([]);
  });

  test("doppelt gespeichert ergibt dieselben Zeilen, ein neuer Wert ersetzt den alten", async () => {
    const id = await start(A);
    await save(id, ALL);
    await db.exec("update public.daily_metrics set updated_at = '2026-01-01T00:00:00Z'");
    const before = await metrics();
    await save(id, ALL);
    expect(await metrics()).toEqual(before.map((row) => ({ ...row, updated_at: expect.any(Date) })));
    expect((await metrics())[0]!.updated_at).not.toEqual(before[0]!.updated_at);
    await save(id, [metric("steps", 9000)]);
    expect(await values()).toEqual([["hrv_garmin", 58.5], ["resting_hr", 54], ["sleep_minutes", 420], ["steps", 9000]]);
  });

  test("nach dem Verbinden in einer anderen Zeitzone gilt für neu geholte Tage die neue", async () => {
    await save(await start(A), ALL);
    await connect(A, key("2"), "Europe/London");
    await save((await take(A))[0]!.id, [metric("steps", 9000)]);
    expect((await metrics()).map(({ metric: name, time_zone }) => [name, time_zone])).toEqual([["hrv_garmin", ZONE], ["resting_hr", ZONE], ["sleep_minutes", ZONE], ["steps", "Europe/London"]]);
  });

  test("kommt ein Tag doppelt vor, gilt der letzte Eintrag", async () => {
    await save(await start(A), [metric("steps", 1), metric("steps", 5, "2026-01-16"), metric("steps", 3), metric("steps", 2)]);
    expect(await values()).toEqual([["steps", 2], ["steps", 5]]);
  });

  test("Werte von Hand und von der Apple Watch bleiben, auch am selben Tag", async () => {
    for (const source of ["manual", "apple"]) await db.query("insert into public.daily_metrics (person_id, day, metric, source, value, time_zone, updated_at) values ($1, $2, 'steps', $3, 100, $4, $5)", [A, DAY, source, ZONE, NOW]);
    const before = await metrics();
    await save(await start(A), ALL);
    expect((await metrics()).filter(({ source }) => source !== "garmin")).toEqual(before);
    expect(await metrics()).toHaveLength(6);
  });

  test.each<[string, () => Promise<unknown>]>([
    ["getrennt", () => disconnect(A)],
    ["getrennt und neu verbunden", () => disconnect(A).then(() => connect(A, key("2")))],
    ["neu verbunden, ohne vorher zu trennen", () => connect(A, key("2"))],
    ["alle Daten gelöscht", () => as(A, "select public.delete_my_data()")],
    ["das Konto gelöscht", () => as(A, "select public.delete_my_account()")],
  ])("während des Abrufs %s: nichts wird gespeichert, auch kein Fehler", async (_, meanwhile) => {
    await connect(B);
    const id = await start(A);
    await meanwhile();
    const before = await connections();
    expect([await save(id, ALL), await save(id, [], "KEY_REJECTED")]).toEqual([false, false]);
    expect(await metrics()).toEqual([]);
    expect(await connections()).toEqual(before);
  });

  test.each(["weight", "hrv_sdnn", "STEPS", "", null, undefined])("der Messwert %j ist nicht erlaubt und lässt alles scheitern", async (name) => {
    const id = await start(A);
    const before = await connections();
    await expect(save(id, [metric("steps", 8240), metric(name, 80)])).rejects.toMatchObject({ code: "23514" });
    expect(await metrics()).toEqual([]);
    expect(await connections()).toEqual(before);
  });

  test.each<[string, object[], string | null]>([
    ["Wert 0", [metric("steps", 4711), metric("resting_hr", 0)], null], ["negativer Wert", [metric("steps", -4711)], null], ["fehlender Wert", [metric("steps", 4711), metric("resting_hr", null)], null],
    ["fehlender Tag", [metric("steps", 4711, null)], null], ["Text statt Wert", [metric("steps", "abc4711")], null], ["Text statt Tag", [metric("steps", 5000, "gestern4711")], null], ["Wert zu groß für die Datenbank", [metric("steps", "4711e999")], null], ["unbekannter Fehlercode", [metric("steps", 4711)], "KAPUTT"], ["leerer Fehlercode", [metric("steps", 4711)], ""],
  ])("%s lässt alles scheitern, und die Meldung nennt weder Werte noch Schlüssel", async (_, list, code) => {
    const id = await start(A);
    const before = await connections();
    const error = await save(id, list, code).then(() => null, (reason: Record<"message" | "detail" | "hint" | "where", string>) => reason);
    expect(error).toMatchObject({ code: "23514", message: "Garmin-Werte abgelehnt" });
    // Die eigenen Texte der Datenbank nennen die ganze Zeile. Sie stünden im Protokoll.
    const told = JSON.stringify([error!.message, error!.detail, error!.hint, error!.where]);
    for (const secret of ["4711", key("1").slice(0, 20), A]) expect(told).not.toContain(secret);
    expect(await metrics()).toEqual([]);
    expect(await connections()).toEqual(before);
  });

  test("Teilerfolg: Die Werte bleiben, der Fehler steht dabei, und der letzte Erfolg bleibt der alte", async () => {
    const id = await start(A);
    expect(await save(id, [metric("steps", 1)], "RATE_LIMITED")).toBe(true);
    expect(await values()).toEqual([["steps", 1]]);
    expect(await connections()).toMatchObject([{ error: "RATE_LIMITED", last_success_at: null }]);

    await save(id, [metric("steps", 2)]);
    const [{ last_success_at: success }] = (await connections()) as [Row];
    expect(await connections()).toMatchObject([{ error: null, last_success_at: expect.any(Date) }]);

    await save(id, [metric("steps", 3)], "UNAVAILABLE");
    expect(await values()).toEqual([["steps", 3]]);
    expect(await connections()).toMatchObject([{ error: "UNAVAILABLE", last_success_at: success }]);
  });

  test("ohne Werte: Mit Fehler steht nur er da, ohne Fehler war es ein Erfolg", async () => {
    const id = await start(A);
    for (const code of ["KEY_REJECTED", "KEY_UNREADABLE", "RATE_LIMITED", "UNAVAILABLE"]) {
      expect(await save(id, [], code)).toBe(true);
      expect(await connections()).toMatchObject([{ error: code, last_success_at: null }]);
    }
    await save(id, []);
    expect(await connections()).toMatchObject([{ error: null, last_success_at: expect.any(Date) }]);
    expect(await metrics()).toEqual([]);
  });
});

// Aufgabe 2.8: Body Battery, Stress, Blutsauerstoff und VO₂max in health_values.
describe("weitere Werte speichern", () => {
  const extra = (name: unknown, value: unknown, day: unknown = DAY, unit: unknown = "points") => ({ day, metric: name, value, unit });
  const EXTRAS = [extra("body_battery_high", 82), extra("stress", 31), extra("oxygen_saturation", 96, DAY, "%"), extra("vo2max", 47.3, DAY, "ml/kg/min")];
  const saveValues = async (connection: string, list: object[]) => (await asServer("select public.save_garmin_values($1, $2) as saved", [connection, JSON.stringify(list)]))[0]!.saved;
  const stored = async () => (await db.query<Row>("select * from public.health_values order by person_id, day, metric, source, hour")).rows;
  const short = async () => (await stored()).map(({ metric: name, source, hour, average }) => `${name} ${source} ${hour} ${average}`);

  test("ein Wert für den ganzen Tag, Person und Zeitzone aus der Verbindung, und der Stand der Verbindung bleibt", async () => {
    await connect(A, key("1"), "Europe/London");
    const id = (await take(A))[0]!.id;
    const before = await connections();
    expect(await saveValues(id, EXTRAS)).toBe(true);
    expect(await stored()).toEqual([["body_battery_high", 82, "points"], ["oxygen_saturation", 96, "%"], ["stress", 31, "points"], ["vo2max", 47.3, "ml/kg/min"]].map(([name, value, unit]) => ({
      person_id: A, metric: name, source: "garmin", day: expect.anything(), hour: 24, samples: 1, total: value, minimum: value, average: value, maximum: value, unit, time_zone: "Europe/London", updated_at: expect.any(Date),
    })));
    expect(await connections()).toEqual(before);
  });

  test("doppelt ergibt dieselben Zeilen, ein neuer Wert ersetzt nur seinen Tag, und im selben Aufruf gilt der letzte", async () => {
    const id = await start(A);
    await saveValues(id, [...EXTRAS, extra("stress", 40, "2026-01-14")]);
    const before = await short();
    await saveValues(id, [...EXTRAS, extra("stress", 40, "2026-01-14")]);
    expect(await short()).toEqual(before);
    await saveValues(id, [extra("stress", 1), extra("stress", 35)]);
    expect(await short()).toEqual(before.map((row) => row.replace("garmin 24 31", "garmin 24 35")));
    await saveValues(id, []);
    expect(await short()).toHaveLength(5);
  });

  test("die Werte der Apple Watch, einzelne Stunden und der andere bleiben unberührt", async () => {
    for (const [person, source, hour] of [[A, "apple", 24], [A, "garmin", 7], [B, "garmin", 24]] as const) {
      await db.query("insert into public.health_values (person_id, metric, source, day, hour, samples, total, minimum, average, maximum, unit, time_zone) values ($1, 'vo2max', $2, $3, $4, 1, 40, 40, 40, 40, 'ml/kg/min', $5)", [person, source, DAY, hour, ZONE]);
    }
    await saveValues(await start(A), EXTRAS);
    expect((await short()).filter((row) => row.startsWith("vo2max"))).toEqual(["vo2max apple 24 40", "vo2max garmin 7 40", "vo2max garmin 24 47.3", "vo2max garmin 24 40"]);
  });

  test.each<[string, () => Promise<unknown>]>([
    ["getrennt", () => disconnect(A)], ["neu verbunden", () => connect(A, key("2"))],
    ["alle Daten gelöscht", () => as(A, "select public.delete_my_data()")], ["das Konto gelöscht", () => as(A, "select public.delete_my_account()")],
  ])("während des Abrufs %s: nichts wird gespeichert", async (_, meanwhile) => {
    const id = await start(A);
    await meanwhile();
    expect(await saveValues(id, EXTRAS)).toBe(false);
    expect(await stored()).toEqual([]);
  });

  test.each<[string, object]>([
    ["ein anderer Messwert", extra("heart_rate", 4711)], ["kein Messwert", extra(null, 4711)], ["kein Wert", extra("stress", null)], ["Text statt Wert", extra("stress", "abc4711")],
    ["Text statt Tag", extra("stress", 4711, "gestern4711")], ["kein Tag", extra("stress", 4711, null)], ["keine Einheit", extra("stress", 4711, DAY, null)], ["zu lange Einheit", extra("stress", 4711, DAY, "x".repeat(21))],
  ])("%s lässt alles scheitern, die alten Werte bleiben, und die Meldung nennt keine", async (_, wrong) => {
    const id = await start(A);
    await saveValues(id, EXTRAS);
    const before = await stored();
    const error = await saveValues(id, [extra("stress", 99), wrong]).then(() => null, (reason: Record<"message" | "detail" | "hint" | "where", string>) => reason);
    expect(error).toMatchObject({ code: "23514", message: "Garmin-Werte abgelehnt" });
    const told = JSON.stringify([error!.message, error!.detail, error!.hint, error!.where]);
    for (const secret of ["4711", A]) expect(told).not.toContain(secret);
    expect(await stored()).toEqual(before);
  });

  test("nur der Server speichert, Herunterladen und Löschen nehmen die Werte mit", async () => {
    const id = await start(A);
    for (const person of [A, null]) await expect(as(person, "select public.save_garmin_values($1, $2)", [id, JSON.stringify(EXTRAS)])).rejects.toThrow("permission denied for function save_garmin_values");
    await saveValues(id, EXTRAS);
    await saveValues(await start(B), EXTRAS);
    const [{ data }] = (await as(A, "select public.export_my_data() as data")) as [{ data: Record<string, Row[]> }];
    expect(data.health_values!.map(({ metric: name }) => name)).toEqual(["body_battery_high", "oxygen_saturation", "stress", "vo2max"]);
    await as(A, "select public.delete_my_data()");
    expect((await stored()).map(({ person_id }) => person_id)).toEqual(Array(4).fill(B));
  });
});

describe("Herunterladen und Löschen", () => {
  test("Herunterladen nennt den Stand der eigenen Verbindung, nie den Schlüssel", async () => {
    await connect(B, key("2"));
    const id = await start(A);
    await save(id, [], "RATE_LIMITED");
    const [{ data }] = (await as(A, "select public.export_my_data() as data")) as [{ data: Row }];
    expect(data.garmin_connections).toEqual([{ id, time_zone: ZONE, connected_at: expect.any(String), last_try_at: expect.any(String), last_success_at: null, error: "RATE_LIMITED" }]);
    for (const secret of [key("1"), key("2"), "encrypted_key", A, B]) expect(JSON.stringify(data)).not.toContain(secret);
  });

  test.each(["delete_my_data", "delete_my_account"])("%s entfernt die eigene Verbindung und die Werte von Garmin, beim anderen bleibt beides", async (name) => {
    for (const person of [A, B]) await save(await start(person), ALL);
    const [connection, values] = [await connections(), await metrics()];
    await as(A, `select public.${name}()`);
    expect(await connections()).toEqual(connection.filter(({ person_id }) => person_id === B));
    expect(await metrics()).toEqual(values.filter(({ person_id }) => person_id === B));
  });
});

// Die Testdatenbank hat nur eine Verbindung, echtes Warten lässt sich hier nicht nachstellen. Geprüft wird deshalb, was gesperrt ist und wann.
describe("gleichzeitige Aufrufe", () => {
  test("Verbinden und Löschen einer Person kommen nacheinander dran, verschiedene Personen warten nicht aufeinander", async () => {
    const lock = (person: string, sql: string) => db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: person, role: "authenticated" })]);
      await tx.exec(`set local role authenticated; ${sql}`);
      return (await tx.query("select classid, objid from pg_locks where locktype = 'advisory' and granted and mode = 'ExclusiveLock'")).rows;
    });
    const connecting = `select public.connect_garmin('${key("1")}', '${ZONE}')`;
    const first = await lock(A, connecting);
    expect(first).toHaveLength(1);
    expect(await lock(A, connecting)).toEqual(first);
    expect(await lock(B, connecting)).not.toEqual(first);
    // Ohne diese Sperre übersähe „Alles löschen“ eine Verbindung, die in dem Moment entsteht. Sie bliebe übrig, und ihr erster Abruf und das Löschen könnten sich gegenseitig blockieren.
    for (const name of ["delete_my_data", "delete_my_account"]) expect(await lock(A, `select public.${name}()`), name).toEqual(first);
    // Dass erst gesperrt und dann gelöscht wird, ist mit einer Verbindung nicht zu sehen, nur im Quelltext.
    const { rows } = await db.query("select proname as name, prosrc ~ 'pg_advisory_xact_lock\\([^;]+;\\s+delete from public\\.garmin_connections ' as sorted from pg_proc where proname in ('connect_garmin', 'delete_my_data') order by proname");
    expect(rows).toEqual(["connect_garmin", "delete_my_data"].map((name) => ({ name, sorted: true })));
  });

  test("erst die Verbindung, dann die Werte: Speichern und Löschen sperren in derselben Reihenfolge", async () => {
    // Sonst bliebe nach „Alles löschen“ ein Wert zurück, der im selben Moment ankam, oder beide warteten gegenseitig.
    // Kurz bevor sich bei den Tageswerten etwas ändert, bricht ein Trigger ab und nennt, ob die Verbindung noch frei ist. In xmax steht, wer eine Zeile zuletzt gesperrt hat.
    const id = await start(A);
    const beforeValues = (change: "insert" | "delete", role: "authenticated" | "service_role", sql: string) => db.transaction(async (tx) => {
      await tx.exec(`create function public.look() returns trigger language plpgsql security definer as $$ begin
          raise exception 'frei: %', (select count(*) from public.garmin_connections where xmax = 0);
        end $$;
        create trigger look before ${change} on public.daily_metrics for each statement execute function public.look();`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A, role })]);
      await tx.exec(`set local role ${role}; ${sql}`);
    });
    expect((await db.query("select from public.garmin_connections where xmax = 0")).rows).toHaveLength(1); // Gegenprobe: Jetzt ist sie frei.
    await expect(beforeValues("insert", "service_role", `select public.save_garmin('${id}', '${JSON.stringify(ALL)}')`)).rejects.toThrow("frei: 0");
    await db.exec("update public.garmin_connections set error = error"); // setzt xmax zurück
    for (const name of ["delete_my_data", "delete_my_account"]) await expect(beforeValues("delete", "authenticated", `select public.${name}()`), name).rejects.toThrow("frei: 0");
  });
});

describe("die Datei", () => {
  const file = () => readFileSync(new URL("../../supabase/migrations/20270127000000_garmin.sql", import.meta.url), "utf8");
  const lastBlock = () => file().slice(file().lastIndexOf("do $do$"));
  const definitions = async () => (await db.query<{ text: string }>("select pg_get_functiondef(oid) as text from pg_proc where proname in ('export_my_data', 'delete_my_data', 'connect_garmin', 'take_garmin_connections', 'save_garmin') order by proname")).rows;

  test("noch einmal ausgeführt bricht sie ab und ändert nichts, nur der letzte Block lässt sich wiederholen", async () => {
    await connect(A);
    const before = [await definitions(), await connections()];
    await expect(db.exec(file())).rejects.toThrow("already exists");
    expect([await definitions(), await connections()]).toEqual(before);
    await db.exec(lastBlock());
    expect([await definitions(), await connections()]).toEqual(before);
  });

  test.each([["export_my_data", "jsonb"], ["delete_my_data", "void"]])("fehlt in %s die Stelle zum Ergänzen, bricht sie ab, statt Garmin auszulassen", async (name, returns) => {
    const before = await definitions();
    await db.exec(`create or replace function public.${name}() returns ${returns} language sql as 'select null::${returns}'`);
    try {
      await expect(db.exec(lastBlock())).rejects.toThrow(`${name}: Stelle für garmin_connections fehlt`);
    } finally {
      for (const { text } of before) await db.exec(text);
    }
  });
});
