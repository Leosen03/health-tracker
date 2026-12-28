import { createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { allowInvites, createDatabase, queryAs } from "../support/supabase";

// Erfundene Personen und Codes. Die Datenbank ist echtes Postgres mit den Regeln aus den Migrationen.
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const signedIn = (sub: string) => ({ sub, role: "authenticated", aal: "aal1" });
/** Die Prüfsumme eines Codes. Mehr bekommt die Datenbank nie. */
const hash = (code: string | number) => createHash("sha256").update(`Code ${code}`).digest("hex");

let db: PGlite;

const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);
const asServer = async (sql: string, code: string | null) => ((await queryAs(db, "service_role", null, `select ${sql} as answer`, [code])).rows[0] as { answer: unknown }).answer;
const redeem = (code: string | null) => asServer("public.redeem_invite_code($1)", code);
const release = (code: string | null) => asServer("public.release_invite_code($1)", code);
/** Legt Codes an wie die App, alle in einer Anweisung. */
const create = (person: string, ...codes: string[]) => as(person, `insert into public.invite_codes (code_hash) values ${codes.map((_, index) => `($${index + 1})`).join(", ")}`, codes);
const everything = async () => (await db.query("select * from public.invite_codes order by code_hash")).rows;
/** Lässt für alle Codes so viel Zeit vergehen. */
const wait = (time: string) => db.query("update public.invite_codes set created_at = created_at - $1::interval, expires_at = expires_at - $1::interval, used_at = used_at - $1::interval", [time]);
/** So viele Konten gibt es ab jetzt. A und B sind immer dabei, denn mit ihrem Konto verschwänden auch ihre Codes. */
const accounts = async (count: number) => {
  await db.query("delete from auth.users where id not in ($1, $2)", [A, B]);
  await db.query("insert into auth.users (id) select gen_random_uuid() from generate_series(3, $1::int)", [count]);
};

beforeAll(async () => {
  db = await createDatabase();
  await allowInvites(db, [A, B]); // Wer einladen darf, prüft grenzen.test.ts.
});
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("truncate public.invite_codes");
  await accounts(2);
});

describe("einlösen", () => {
  test("ein Code gilt genau einmal, die anderen bleiben offen", async () => {
    await create(A, hash(1), hash(2));
    expect([await redeem(hash(1)), await redeem(hash(1)), await redeem(hash(1))]).toEqual(["ok", "invalid", "invalid"]);
    expect((await db.query("select code_hash from public.invite_codes where used_at is not null")).rows).toEqual([{ code_hash: hash(1) }]);
    expect(await redeem(hash(2))).toBe("ok");
  });

  test("er gilt bis zum Ende des siebten Tages und keinen Moment länger", async () => {
    await create(A, hash(1), hash(2));
    await wait("6 days 23 hours 59 minutes");
    expect(await redeem(hash(1))).toBe("ok");
    await wait("1 minute");
    expect(await redeem(hash(2))).toBe("invalid");
  });

  test("unbekannt, benutzt und abgelaufen sind nicht zu unterscheiden, und nichts ändert sich", async () => {
    await create(A, hash("alt"));
    await wait("7 days");
    await create(A, hash("benutzt"), hash("offen"));
    await redeem(hash("benutzt"));
    const before = await everything();
    for (const code of [hash("unbekannt"), hash("benutzt"), hash("alt")]) expect(await redeem(code)).toBe("invalid");
    // Auch nichts, was einem offenen Code nur ähnlich sieht.
    for (const code of ["offen", hash("offen").toUpperCase(), ` ${hash("offen")}`, hash("offen").slice(0, -1), "%", "", null]) expect(await redeem(code)).toBe("invalid");
    expect(await everything()).toEqual(before);
  });
});

describe("höchstens 20 Konten", () => {
  test.each([[2, "ok"], [18, "ok"], [19, "ok"], [20, "full"], [21, "full"]])("bei %i Konten: %s", async (count, answer) => {
    await accounts(count);
    await create(A, hash(1));
    expect(await redeem(hash(1))).toBe(answer);
  });

  test("ist es voll, bleibt der Code offen und gilt, sobald ein Platz frei wird", async () => {
    await accounts(20);
    await create(A, hash(1));
    const before = await everything();
    expect([await redeem(hash(1)), await redeem(hash(1))]).toEqual(["full", "full"]);
    expect(await everything()).toEqual(before);
    await accounts(19);
    expect(await redeem(hash(1))).toBe("ok");
  });

  test("gerade eingelöste Codes zählen mit, egal von wem: Ihr Konto entsteht vielleicht erst", async () => {
    await accounts(18);
    await create(A, hash(1), hash(2));
    await create(B, hash(3));
    expect([await redeem(hash(1)), await redeem(hash(3)), await redeem(hash(2))]).toEqual(["ok", "ok", "full"]);
  });

  test("nach einer Minute zählt nur noch das Konto, bis dahin beides", async () => {
    await accounts(18);
    await create(A, hash(1), hash(2));
    expect(await redeem(hash(1))).toBe("ok");
    await accounts(19);
    await wait("30 seconds");
    expect(await redeem(hash(2))).toBe("full");
    await wait("30 seconds");
    expect(await redeem(hash(2))).toBe("ok");
  });

  test("ohne gültigen Code erfährt niemand, dass es voll ist", async () => {
    await create(A, hash("alt"));
    await wait("7 days");
    await create(A, hash("benutzt"), hash("offen"));
    await redeem(hash("benutzt"));
    await accounts(20);
    for (const code of [hash("unbekannt"), hash("benutzt"), hash("alt"), "", null]) expect(await redeem(code)).toBe("invalid");
    expect(await redeem(hash("offen"))).toBe("full"); // Gegenprobe: Es ist voll.
  });
});

describe("wieder freigeben", () => {
  test("danach gilt der Code wieder genau einmal, mit unverändertem Ablauf", async () => {
    await create(A, hash(1));
    const before = await everything();
    await redeem(hash(1));
    expect([await release(hash(1)), await release(hash(1))]).toEqual([true, false]);
    expect(await everything()).toEqual(before);
    expect([await redeem(hash(1)), await redeem(hash(1))]).toEqual(["ok", "invalid"]);
  });

  test("ein inzwischen abgelaufener Code wird dadurch nicht wieder gültig", async () => {
    await create(A, hash(1));
    await redeem(hash(1));
    await wait("7 days");
    expect(await release(hash(1))).toBe(true);
    expect(await redeem(hash(1))).toBe("invalid");
  });

  test("offene und unbekannte ändert es nicht, und nie wird ein anderer frei", async () => {
    await create(A, hash("offen"), hash("benutzt"));
    await redeem(hash("benutzt"));
    const before = await everything();
    for (const code of [hash("offen"), hash("unbekannt"), "benutzt", hash("benutzt").toUpperCase(), "%", "", null]) expect(await release(code)).toBe(false);
    expect(await everything()).toEqual(before);
  });

  test("der Platz ist sofort wieder zu haben", async () => {
    await accounts(19);
    await create(A, hash(1), hash(2));
    expect([await redeem(hash(1)), await redeem(hash(2))]).toEqual(["ok", "full"]);
    await release(hash(1));
    expect(await redeem(hash(2))).toBe("ok");
  });
});

describe("höchstens fünf offene Codes je Person", () => {
  const FIVE = [1, 2, 3, 4, 5].map(hash);
  // Eigener Text: In dem von Postgres stünde die ganze Zeile, mit Prüfsumme und Kennung des Kontos.
  const TOO_MANY = { code: "23514", message: "Höchstens fünf offene Codes", detail: undefined };

  test("der sechste wird abgelehnt, andere Personen betrifft das nicht", async () => {
    for (const code of FIVE) await create(A, code);
    await expect(create(A, hash(6))).rejects.toMatchObject(TOO_MANY);
    expect(await everything()).toHaveLength(5);
    await create(B, hash(6));
  });

  test("auf einmal gehen fünf, aber nicht sechs, und dann entsteht gar keiner", async () => {
    await expect(create(A, ...FIVE, hash(6))).rejects.toMatchObject(TOO_MANY);
    expect(await everything()).toEqual([]);
    await create(A, ...FIVE.slice(0, 3));
    await expect(create(A, hash(4), hash(5), hash(6))).rejects.toMatchObject(TOO_MANY);
    expect(await everything()).toHaveLength(3);
    await create(A, hash(4), hash(5));
  });

  test("benutzte, abgelaufene und zurückgezogene zählen nicht", async () => {
    await create(A, ...FIVE);
    await wait("7 days");
    await create(A, ...[6, 7, 8, 9, 10].map(hash));
    await expect(create(A, hash(11))).rejects.toMatchObject(TOO_MANY);
    await redeem(hash(6));
    await create(A, hash(11));
    await as(A, "delete from public.invite_codes where code_hash = $1", [hash(7)]);
    await create(A, hash(12));
    await expect(create(A, hash(13))).rejects.toMatchObject(TOO_MANY);
  });
});

describe("was wer darf", () => {
  beforeEach(async () => {
    await create(A, hash("offen"), hash("benutzt"));
    await redeem(hash("benutzt"));
  });

  test("anlegen: Alles außer der Prüfsumme legt die Datenbank fest", async () => {
    const { rows } = await db.query("select person_id, created_at > now() - interval '1 minute' as fresh, expires_at - created_at = interval '7 days' as week, used_at from public.invite_codes where code_hash = $1", [hash("offen")]);
    expect(rows).toEqual([{ person_id: A, fresh: true, week: true, used_at: null }]);
  });

  test("anlegen geht nicht ohne Person, ohne Anmeldung und nicht mit dem Code selbst", async () => {
    const before = await everything();
    const insert = "insert into public.invite_codes (code_hash) values ($1)";
    await expect(queryAs(db, "authenticated", { role: "authenticated" }, insert, [hash("neu")])).rejects.toThrow("row-level security");
    await expect(queryAs(db, "anon", null, insert, [hash("neu")])).rejects.toThrow("permission denied");
    for (const wrong of ["7K3M-0000-ABCD-EFGH-JKMN", hash("neu").toUpperCase(), `${hash("neu")}\n`, ""]) await expect(create(A, wrong)).rejects.toThrow("violates check constraint");
    expect(await everything()).toEqual(before);
  });

  test.each([["person_id", B], ["created_at", "2099-01-01T00:00:00Z"], ["expires_at", "2099-01-01T00:00:00Z"], ["used_at", null]])("%s lässt sich weder mitschicken noch ändern", async (column, value) => {
    const before = await everything();
    await expect(as(A, `insert into public.invite_codes (code_hash, ${column}) values ($1, $2)`, [hash("neu"), value])).rejects.toThrow("permission denied");
    await expect(as(A, `update public.invite_codes set ${column} = $1`, [value])).rejects.toThrow("permission denied");
    await expect(as(A, `insert into public.invite_codes (code_hash) values ($1) on conflict (code_hash) do update set ${column} = excluded.${column}`, [hash("benutzt")])).rejects.toThrow("permission denied");
    expect(await everything()).toEqual(before);
  });

  test.each([["ohne Anmeldung", "anon", null], ["mit dem Konto, das eingeladen hat", "authenticated", signedIn(A)], ["mit einem fremden Konto", "authenticated", signedIn(B)]] as const)("einlösen und freigeben kann nur der Server, nicht %s", async (_, role, claims) => {
    const before = await everything();
    for (const call of ["redeem_invite_code", "release_invite_code"]) {
      for (const code of ["offen", "benutzt"]) await expect(queryAs(db, role, claims, `select public.${call}($1)`, [hash(code)])).rejects.toThrow(`permission denied for function ${call}`);
    }
    expect(await everything()).toEqual(before);
  });

  test("fremde Codes sind unsichtbar, und zurückziehen kann man nur eigene", async () => {
    const before = await everything();
    expect((await as(B, "select code_hash from public.invite_codes")).rows).toEqual([]);
    await as(B, "delete from public.invite_codes");
    expect(await everything()).toEqual(before);
    expect((await as(A, "select code_hash from public.invite_codes")).rows).toHaveLength(2);
    await as(A, "delete from public.invite_codes where code_hash = $1", [hash("offen")]);
    expect(await redeem(hash("offen"))).toBe("invalid");
  });

  test("der Server kommt weder an die Codes noch an die Konten heran, nur über die zwei Funktionen", async () => {
    const before = await everything();
    for (const sql of [
      "select * from public.invite_codes", `insert into public.invite_codes (code_hash, person_id) values ('${hash("neu")}', '${A}')`, "update public.invite_codes set used_at = null",
      "delete from public.invite_codes", "truncate public.invite_codes", "select * from auth.users",
    ]) await expect(queryAs(db, "service_role", null, sql)).rejects.toThrow("permission denied");
    expect(await everything()).toEqual(before);
  });
});

// Die Testdatenbank hat nur eine Verbindung, echtes Warten lässt sich hier nicht nachstellen. Geprüft wird deshalb, was gesperrt ist und wann.
describe("gleichzeitige Aufrufe", () => {
  /** Führt etwas aus und fragt danach in derselben Transaktion nach den Sperren. Sie bleiben bis zu deren Ende. */
  const locksAfter = (role: "authenticated" | "service_role", claims: object | null, sql: string, code: string, locks: string) => db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.exec(`set local role ${role}`);
    await tx.query(sql, [code]);
    return (await tx.query(locks)).rows;
  });

  test("Einlösungen kommen nacheinander dran, gesperrt wird vor dem Prüfen", async () => {
    // Sonst sähen zwei gleichzeitige beide 19 Konten. Mit einem unbekannten Code ist nach dem Prüfen Schluss, was dann gesperrt ist, kam also vorher.
    const mode = "select mode from pg_locks where relation = 'public.invite_codes'::regclass and granted and mode = 'ShareRowExclusiveLock'";
    expect(await locksAfter("service_role", null, "select public.redeem_invite_code($1)", hash("unbekannt"), mode)).toEqual([{ mode: "ShareRowExclusiveLock" }]);
  });

  test("neue Codes einer Person entstehen nacheinander, verschiedene Personen warten nicht aufeinander", async () => {
    const key = (person: string, code: string) => locksAfter("authenticated", signedIn(person), "insert into public.invite_codes (code_hash) values ($1)", code, "select classid, objid from pg_locks where locktype = 'advisory' and granted and mode = 'ExclusiveLock'");
    const first = await key(A, hash(1));
    expect(first).toHaveLength(1);
    expect(await key(A, hash(2))).toEqual(first);
    const other = await key(B, hash(3));
    expect(other).toHaveLength(1);
    expect(other).not.toEqual(first);
    // Dass erst gesperrt und dann gezählt wird, ist mit einer Verbindung nicht zu sehen, nur im Quelltext.
    const { rows } = await db.query("select prosrc ~ 'pg_advisory_xact_lock\\([^;]+;\\s+if \\(select count' as sorted from pg_proc where proname = 'limit_open_invite_codes'");
    expect(rows).toEqual([{ sorted: true }]);
  });
});
