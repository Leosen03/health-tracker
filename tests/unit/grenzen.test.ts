import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { allowInvites, createDatabase, queryAs } from "../support/supabase";

// Die Datei zu 6.16: wer einladen darf und welche Grenzen gelten. Erfundene Personen, die Datenbank ist echtes Postgres.
const FILE = readFileSync(new URL("../../supabase/migrations/20270118000000_grenzen.sql", import.meta.url), "utf8");
const [A, B, C] = ["a", "b", "c"].map((end) => `00000000-0000-4000-8000-00000000000${end}`) as [string, string, string];
const idOf = (who: string) => who.replace("4000", "4001");
const id = (n: number, part = "0") => `00000000-0000-4000-8000-${part}${String(n).padStart(11, "0")}`;

let db: PGlite;
const as = (person: string, sql: string, params: unknown[] = [], claims: object = {}) => queryAs(db, "authenticated", { sub: person, role: "authenticated", aal: "aal1", ...claims }, sql, params);
const call = async (person: string, sql: string, params: unknown[] = []) => ((await as(person, `select ${sql} as answer`, params)).rows[0] as { answer: unknown }).answer;
const code = (person: string, n: number, claims?: object) => as(person, "insert into public.invite_codes (code_hash) values ($1)", [String(n).padStart(64, "0")], claims);
const count = async (table: string, where = "true") => (await db.query<{ n: number }>(`select count(*)::int as n from public.${table} where ${where}`)).rows[0]!.n;

beforeAll(async () => void (db = await createDatabase()));
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("truncate public.invite_codes, public.weight_photos, public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items; update auth.users set raw_app_meta_data = null");
  for (const who of [A, B, C]) await db.query("insert into public.profiles (person_id, id, username) values ($1, $2, $3)", [who, idOf(who), who.at(-1)!.repeat(3)]);
  await db.query("insert into public.friendships (person_a, person_b, requested_by, accepted_at) values ($1, $2, $1, now()), ($1, $3, $1, now())", [A, B, C]);
});

describe("einladen", () => {
  test("nur mit dem Vermerk beim Konto, und ohne ihn sofort nicht mehr", async () => {
    await allowInvites(db, [A]);
    expect([await call(A, "public.may_invite()"), await call(B, "public.may_invite()")]).toEqual([true, false]);
    await code(A, 1);
    await expect(code(B, 2)).rejects.toMatchObject({ code: "42501" });
    await db.exec("update auth.users set raw_app_meta_data = raw_app_meta_data - 'einladen'");
    await expect(code(A, 3)).rejects.toMatchObject({ code: "42501" });
    expect(await count("invite_codes")).toBe(1);
  });

  test("niemand berechtigt sich selbst, auch nicht mit einem Token, in dem es steht", async () => {
    await expect(as(B, "update auth.users set raw_app_meta_data = '{\"einladen\": true}'")).rejects.toThrow("permission denied");
    const claims = { app_metadata: { einladen: true }, user_metadata: { einladen: true } };
    await expect(code(B, 1, claims)).rejects.toMatchObject({ code: "42501" });
    // Und auch wer darf, legt keinen Code für jemand anderen an.
    await allowInvites(db, [A]);
    await expect(as(A, "insert into public.invite_codes (code_hash, person_id) values ($1, $2)", ["0".repeat(64), B])).rejects.toThrow("permission denied");
  });

  test.each(["{}", '{"einladen": false}', '{"einladen": null}', '{"einladen": "true"}', '{"einladen": 1}', '{"einladen": [true]}', "null", "[]"])("%s reicht nicht", async (metadata) => {
    await db.query("update auth.users set raw_app_meta_data = $1::jsonb where id = $2", [metadata, B]);
    expect(await call(B, "public.may_invite()")).toBe(false);
    await expect(code(B, 1)).rejects.toMatchObject({ code: "42501" });
  });
});

describe("Gruppen", () => {
  const create = (who: string, n: number, name = "Lauftreff") => call(who, "public.create_group($1, $2, $3)", [id(n), name, ["steps"]]);
  const invite = (who: string, other: string, n: number) => call(who, "public.invite_to_group($1, $2)", [id(n), idOf(other)]);
  const accept = (who: string, n: number) => call(who, "public.answer_invite($1, true, $2)", [id(n), ["steps"]]);

  test("zehn gehen, die elfte weder durch Erstellen noch durch Beitreten, und nach einem Austritt wieder eine", async () => {
    for (let n = 1; n <= 10; n++) expect(await create(B, n)).toBe("created");
    expect(await create(B, 10)).toBe("created"); // noch einmal gesendet
    await expect(create(B, 11)).rejects.toMatchObject({ code: "HT001" });
    await create(A, 12);
    expect(await invite(A, B, 12)).toBe("invited"); // Einladen lässt sich B trotzdem.
    await expect(accept(B, 12)).rejects.toMatchObject({ code: "HT001" });
    expect([await count("groups"), await count("group_members", `person_id = '${B}' and joined_at is not null`)]).toEqual([11, 10]);
    await call(B, "public.leave_group($1)", [id(1)]);
    expect(await accept(B, 12)).toBe(true);
  });

  test("20 offene Einladungen gehen, die 21. nicht, und Zusagen und Absagen machen Platz", async () => {
    for (let n = 1; n <= 10; n++) {
      await create(A, n);
      for (const other of [B, C]) expect(await invite(A, other, n)).toBe("invited");
    }
    // Mehr als zehn eigene Gruppen gibt es nicht, deshalb kommt noch ein Freund dazu.
    await db.query("insert into public.profiles (person_id, id, username) values ($1, $2, 'ddd')", [A.replace(/a$/, "d"), idOf(A.replace(/a$/, "d"))]);
    const D = A.replace(/a$/, "d");
    await db.query("insert into public.friendships (person_a, person_b, requested_by, accepted_at) values ($1, $2, $1, now())", [A, D]);
    await expect(invite(A, D, 1)).rejects.toMatchObject({ code: "HT002" });
    expect(await invite(A, B, 1)).toBe("invited"); // schon eingeladen, das ändert nichts
    expect(await accept(B, 1)).toBe(true);
    expect(await invite(A, D, 1)).toBe("invited");
    await expect(invite(A, D, 2)).rejects.toMatchObject({ code: "HT002" });
    await call(C, "public.answer_invite($1, false, $2)", [id(2), ["steps"]]);
    expect(await invite(A, D, 2)).toBe("invited");
  });
});

describe("Fotos", () => {
  const photo = (who: string, n: number, size: number) => as(who, "insert into public.weight_photos (id, content) values ($1, repeat('A', $2::int))", [id(n), size]);

  test("bis 20 MB je Konto, das nächste nicht, und Löschen macht Platz", async () => {
    for (let n = 1; n <= 7; n++) await photo(A, n, n === 7 ? 2_000_000 : 3_000_000);
    await expect(photo(A, 8, 1)).rejects.toMatchObject({ code: "HT003" });
    expect(await count("weight_photos")).toBe(7);
    await photo(B, 9, 3_000_000); // Andere Konten haben ihren eigenen Platz.
    await as(A, "delete from public.weight_photos where id = $1", [id(1)]);
    await photo(A, 8, 3_000_000);
  });

  test("das Zurückspielen einer Sicherung geht auch über die Grenze", async () => {
    for (let n = 1; n <= 8; n++) await queryAs(db, "service_role", {}, "insert into public.weight_photos (person_id, id, content) values ($1, $2, repeat('A', 3000000))", [A, id(n)]);
    expect(await count("weight_photos")).toBe(8);
    await expect(photo(A, 9, 1)).rejects.toMatchObject({ code: "HT003" });
  });

  test("ein schon gespeichertes bleibt ein doppeltes, auch wenn alles voll ist", async () => {
    for (let n = 1; n <= 7; n++) await photo(A, n, n === 7 ? 2_000_000 : 3_000_000);
    await expect(photo(A, 1, 3_000_000)).rejects.toMatchObject({ code: "23505" });
  });
});

test("Gleichzeitige kommen nacheinander dran: Gesperrt wird vor dem Zählen, und je Person", async () => {
  // Die Testdatenbank kennt nur eine Verbindung, deshalb hier nur die Reihenfolge im Quelltext.
  const { rows } = await db.query("select proname, prosrc ~ 'pg_advisory_xact_lock\\([^;]+;\\s+if \\(select' as sorted, prosrc ~ 'if \\(select (?!.*pg_advisory)' as counts from pg_proc where proname in ('limit_groups', 'limit_photos') order by 1");
  expect(rows).toEqual([{ proname: "limit_groups", sorted: true, counts: true }, { proname: "limit_photos", sorted: true, counts: true }]);
});

test("die Datei lässt sich wiederholen, und wer schon darüber liegt, behält alles", async () => {
  await db.exec("alter table public.group_members disable trigger limit_groups");
  for (let n = 1; n <= 12; n++) await call(A, "public.create_group($1, 'Alt', $2)", [id(n), ["steps"]]);
  for (let n = 0; n < 2; n++) await db.exec(FILE);
  expect(await count("group_members")).toBe(12);
  await expect(call(A, "public.create_group($1, 'Neu', $2)", [id(13), ["steps"]])).rejects.toMatchObject({ code: "HT001" });
  expect(await call(A, "public.rename_group($1, 'Neuer Name')", [id(1)])).toBe(true);
  // Auch ein neuer Name der Person und das Löschen gehen, und eingeladene Freunde bleiben eingeladen.
  await call(A, "public.invite_to_group($1, $2)", [id(1), idOf(B)]);
  await call(A, "public.set_username('neuer_name')");
  await call(A, "public.delete_my_data()");
  expect(await count("group_members", `person_id = '${A}'`)).toBe(0);
});

test("ohne die Datei davor bricht sie ab", async () => {
  await db.exec("alter function public.delete_my_account() rename to weg");
  try {
    await expect(db.exec(FILE)).rejects.toThrow("Zuerst 20270117000000_konto_loeschen.sql ausführen");
  } finally {
    await db.exec("alter function public.weg() rename to delete_my_account");
  }
});
