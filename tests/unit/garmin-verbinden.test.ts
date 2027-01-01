import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as daily } from "../../app/api/garmin/route";
import { POST as onOpen } from "../../app/konto/garmin/route";
import { connectGarmin, disconnectGarmin } from "../../garmin/aktionen";
import { lockKey, unlockKey } from "../../garmin/schloss";
import { getGarmin } from "../../garmin/verbindung";
import { createDatabase, restAs, supabaseFetch } from "../support/supabase";

// Erfundene Personen, Schlüssel und Werte, nur für diese Tests.
const [A, B] = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"] as const;
const KEY = "erfundener-schluessel-a";
const ZONE = "Europe/Berlin";
const NOW = "2026-01-16T08:00:00Z";
const LATER = "2026-01-16T08:31:00Z";
const CRON = "geheimnis-nur-fuer-tests";

const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person };
  },
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, init?.method ?? "GET", new URL(String(input)), init?.body ? JSON.parse(String(init.body)) : {});
        return Response.json(data, { status });
      },
    },
  }),
}));

/** Nachgestelltes Garmin: welcher Schlüssel gilt, was dazwischen passiert und womit es sonst antwortet. */
let garmin: { valid: string[]; status: number; /** Danach ist Schluss mit 429. */ limit: number; meanwhile?: () => Promise<unknown>; extras: () => Response; asked: string[] };
const printed: unknown[] = [];

beforeAll(async () => {
  state.db = await createDatabase();
});
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate garmin_connections, daily_metrics, health_values");
  state.person = A;
  garmin = { valid: [KEY], status: 200, limit: Infinity, asked: [], extras: () => Response.json({ data: [{ calendarDate: "2026-01-15", source: "garmin", bodyBattery: { maxValue: 85 }, stress: { avgLevel: 27 } }] }) };
  printed.length = 0;
  vi.spyOn(console, "error").mockImplementation((...args) => void printed.push(...args));
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  vi.stubEnv("GARMIN_SCHLUESSEL", Buffer.alloc(32, 9).toString("base64"));
  vi.stubEnv("SUPABASE_URL", "https://projekt.test");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
  vi.stubEnv("CRON_SECRET", CRON);
  const asServer = supabaseFetch(state.db, "sb_secret_test");
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    if (url.host === "projekt.test") return asServer(input, init);
    garmin.asked.push(url.pathname + url.search);
    if (garmin.asked.length > garmin.limit) return new Response(null, { status: 429 });
    if (garmin.status !== 200) return new Response(null, { status: garmin.status });
    const authorization = new Headers(init.headers).get("authorization")!;
    if (!garmin.valid.includes(authorization.replace(/^(ApiKey|Bearer) /, ""))) return new Response(null, { status: 401 });
    if (init.method === "POST") return new Response(authorization.replace("ApiKey ", ""));
    await garmin.meanwhile?.();
    const [service, day] = [url.pathname.split("/")[1], "2026-01-15"];
    if (service === "sleep-service") return Response.json([{ calendarDate: day, sleepTimeSeconds: 27_000 }]);
    if (service === "hrv-service") return Response.json({ hrvSummaries: [{ calendarDate: day, lastNightAvg: 58 }] });
    if (url.pathname.endsWith("/dailysummaries")) return garmin.extras();
    if (service === "metrics-service") return Response.json([{ generic: { calendarDate: day, vo2MaxPreciseValue: 47.3 } }]);
    if (service === "usersummary-service") return Response.json([{ calendarDate: day, totalSteps: 8240 }]);
    const wanted = url.searchParams.get("date");
    return Response.json({ calendarDate: wanted, ...(wanted === day && { restingHeartRate: 53 }) });
  });
});
afterEach(() => {
  // Gilt für jeden Test: Der Schlüssel steht nie im Protokoll.
  expect(JSON.stringify(printed)).not.toContain(KEY);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const connect = (key = KEY, timeZone = ZONE) => connectGarmin({ key, timeZone });
const saved = async () => (await state.db.query<{ line: string }>("select person_id || ' ' || day || ' ' || metric || ' ' || source || ' ' || value as line from daily_metrics order by metric")).rows.map(({ line }) => line);
const connections = async () => (await state.db.query<{ person_id: string; encrypted_key: string; error: string | null; last_success_at: Date | null }>("select * from garmin_connections order by person_id")).rows;
const values = (person: string) => [`${person} 2026-01-15 hrv_garmin garmin 58`, `${person} 2026-01-15 resting_hr garmin 53`, `${person} 2026-01-15 sleep_minutes garmin 450`, `${person} 2026-01-15 steps garmin 8240`];
const pulses = () => garmin.asked.filter((path) => path.includes("dailyHeartRate")).length;
const run = (authorization?: string) => daily(new Request("https://app.test/api/garmin", { method: "POST", headers: authorization ? { authorization } : {} }));

describe("Verschlüsselung", () => {
  test("nur dieselbe Person und dasselbe Geheimnis öffnen den Schlüssel, und jedes Mal steht etwas anderes da", () => {
    const locked = lockKey(KEY, A);
    expect(unlockKey(locked, A)).toBe(KEY);
    expect(locked).not.toBe(lockKey(KEY, A));
    expect(() => unlockKey(locked, B)).toThrow();
    const changed = Buffer.from(locked, "base64");
    changed[changed.length - 1]! ^= 1;
    expect(() => unlockKey(changed.toString("base64"), A)).toThrow();
    vi.stubEnv("GARMIN_SCHLUESSEL", Buffer.alloc(32, 8).toString("base64"));
    expect(() => unlockKey(locked, A)).toThrow();
  });
});

describe("Verbinden", () => {
  test("holt 28 Tage, speichert die Werte und den Schlüssel nur verschlüsselt", async () => {
    expect(await connect(` ${KEY}\n`)).toEqual({ incomplete: false });
    expect(await saved()).toEqual(values(A));
    expect(pulses()).toBe(28);
    const [row] = await connections();
    expect(row!.encrypted_key).not.toContain(Buffer.from(KEY).toString("base64").slice(0, 12));
    expect(unlockKey(row!.encrypted_key, A)).toBe(KEY);
    expect(await getGarmin()).toMatchObject({ fetched: expect.stringContaining("Uhr"), due: false });
  });

  test.each([
    ["ein falscher Schlüssel", 200, "falscher-schluessel", "nimmt diesen Schlüssel nicht an"],
    ["zu viele Abfragen", 429, "anderer-schluessel", "halben Stunde"],
    ["eine Störung", 500, "anderer-schluessel", "antwortet gerade nicht"],
  ])("%s ändert an der bisherigen Verbindung nichts", async (_, status, key, text) => {
    await connect();
    const before = await connections();
    garmin.status = status;
    expect(await connect(key)).toEqual({ error: expect.stringContaining(text) });
    expect(await connections()).toEqual(before);
  });

  test.each(["", "kurz", "mit leerzeichen drin", "mit\nzeilenumbruch", "ä".repeat(20), "x".repeat(2001), null])("%j fragt Garmin gar nicht erst", async (key) => {
    expect(await connectGarmin({ key: key as string, timeZone: ZONE })).toHaveProperty("error");
    expect(garmin.asked).toEqual([]);
  });

  test("bricht Garmin mittendrin ab, sagt die App das und holt später noch einmal alle 28 Tage, bis alles da war", async () => {
    garmin.limit = 6;
    expect(await connect()).toEqual({ incomplete: true });
    const shown = await getGarmin();
    expect(shown).toMatchObject({ problem: "wait" });
    expect(shown).not.toHaveProperty("fetched");
    const again = async (limit: number) => {
      Object.assign(garmin, { limit, asked: [] });
      await state.db.exec("update garmin_connections set last_try_at = now() - interval '31 minutes'");
      await onOpen();
      return pulses();
    };
    expect(await again(6)).toBe(3);
    expect(await again(Infinity)).toBe(28);
    expect(await getGarmin()).toMatchObject({ fetched: expect.any(String) });
    expect(await again(Infinity)).toBe(2);
  });

  test("eine erfundene Zeitzone wird abgelehnt", async () => {
    expect(await connect(KEY, "Europa/Bärlin")).toHaveProperty("error");
    expect(await connections()).toEqual([]);
  });

  test("ohne Geheimnis auf dem Server gibt es Garmin nicht, und die Tabelle wird nicht gefragt", async () => {
    vi.stubEnv("GARMIN_SCHLUESSEL", "");
    expect(await getGarmin()).toBeUndefined();
    expect(await connect()).toHaveProperty("error");
    expect(await (await onOpen()).json()).toEqual({ tried: false });
    expect((await run(`Bearer ${CRON}`)).status).toBe(503);
    expect(garmin.asked).toEqual([]);
  });
});

describe("Beim Öffnen der App", () => {
  test("holt erst nach 30 Minuten wieder, dann nur zwei Tage Ruhepuls", async () => {
    await connect();
    await state.db.exec("truncate daily_metrics");
    garmin.asked = [];
    expect(await (await onOpen()).json()).toEqual({ tried: false });
    expect(garmin.asked).toEqual([]);
    await state.db.exec("update garmin_connections set last_try_at = now() - interval '31 minutes'");
    expect(await (await onOpen()).json()).toEqual({ tried: true });
    expect(await saved()).toEqual(values(A));
    expect(pulses()).toBe(2);
  });

  test("holt nur für die angemeldete Person", async () => {
    await connect();
    await state.db.exec("truncate daily_metrics; update garmin_connections set last_try_at = null");
    state.person = B;
    expect(await getGarmin()).toBeNull();
    expect(await (await onOpen()).json()).toEqual({ tried: false });
    expect(await saved()).toEqual([]);
    state.person = "";
    await expect(onOpen()).rejects.toThrow("NEXT_REDIRECT");
  });

  test("getrennt, während Garmin noch antwortet: nichts wird gespeichert", async () => {
    await connect();
    await state.db.exec("truncate daily_metrics; update garmin_connections set last_try_at = null");
    garmin.meanwhile = () => disconnectGarmin();
    await onOpen();
    expect(await connections()).toEqual([]);
    expect(await saved()).toEqual([]);
  });

  test("ein abgelaufener Schlüssel wird vermerkt, die Werte bleiben", async () => {
    await connect();
    await state.db.exec("update garmin_connections set last_try_at = null");
    garmin.valid = [];
    await onOpen();
    expect(await getGarmin()).toMatchObject({ problem: "key" });
    await state.db.query("update garmin_connections set error = 'KEY_UNREADABLE'");
    expect(await getGarmin()).toMatchObject({ problem: "unreadable" });
    expect(await saved()).toEqual(values(A));
  });
});

describe("Weitere Werte (2.8)", () => {
  const extras = async () => (await state.db.query<{ line: string }>("select concat_ws(' ', person_id, day, metric, source, hour, average, unit) as line from health_values order by metric")).rows.map(({ line }) => line);
  const wanted = [`${A} 2026-01-15 body_battery_high garmin 24 85 points`, `${A} 2026-01-15 stress garmin 24 27 points`, `${A} 2026-01-15 vo2max garmin 24 47.3 ml/kg/min`];
  const tokens = () => garmin.asked.filter((path) => path.endsWith("/token")).length;
  const open = async () => {
    await state.db.exec("update garmin_connections set last_try_at = null");
    return (await onOpen()).json();
  };

  test("kommen beim nächsten Abruf dazu, mit 28 Tagen in einer Abfrage, und doppelt ändert nichts", async () => {
    await connect();
    expect(await extras()).toEqual([]);
    garmin.asked = [];
    await open();
    expect(await extras()).toEqual(wanted);
    expect(garmin.asked).toContain("/usersummary-service/v2/dailysummaries?startDate=2025-12-20&endDate=2026-01-15");
    await open();
    expect(await extras()).toEqual(wanted);
    expect(printed).toEqual([]);
  });

  test("scheitern sie, bleibt der Abruf ein Erfolg, und im Protokoll steht nur die Art", async () => {
    await connect();
    garmin.extras = () => new Response(null, { status: 500 });
    expect(await open()).toEqual({ tried: true });
    expect(await extras()).toEqual(wanted.slice(2));
    expect((await connections())[0]).toMatchObject({ error: null });
    expect(printed).toEqual(["Garmin, weitere Werte:", "UNAVAILABLE"]);
  });

  test("solange die Funktion in der Datenbank fehlt, läuft alles andere weiter", async () => {
    await connect();
    await state.db.exec("truncate daily_metrics; alter function save_garmin_values(uuid, jsonb) rename to not_yet");
    try {
      expect(await (await run(`Bearer ${CRON}`)).json()).toEqual({ done: 0, failed: 0 });
      await state.db.exec("update garmin_connections set last_try_at = null");
      expect(await (await run(`Bearer ${CRON}`)).json()).toEqual({ done: 1, failed: 0 });
      expect(await saved()).toEqual(values(A));
      expect((await connections())[0]).toMatchObject({ error: null });
      expect(await extras()).toEqual([]);
    } finally {
      await state.db.exec("alter function not_yet(uuid, jsonb) rename to save_garmin_values");
    }
  });

  test("klappt schon der erste Teil nicht, fragt die App nicht weiter", async () => {
    await connect();
    Object.assign(garmin, { limit: 3, asked: [] });
    await open();
    expect(garmin.asked.some((path) => /dailysummaries|maxmet/.test(path))).toBe(false);
    expect(tokens()).toBe(1);
  });

  test("schon beim ersten Teil getrennt: Mit dem gelöschten Schlüssel fragt die App nicht weiter", async () => {
    await connect();
    garmin.meanwhile = () => disconnectGarmin();
    garmin.asked = [];
    await open();
    expect(tokens()).toBe(1);
  });

  test("getrennt, während Garmin noch antwortet: nichts wird gespeichert", async () => {
    await connect();
    garmin.extras = () => {
      garmin.meanwhile = () => disconnectGarmin();
      return Response.json({ data: [{ calendarDate: "2026-01-15", stress: { avgLevel: 27 } }] });
    };
    await open();
    expect(await connections()).toEqual([]);
    expect(await extras()).toEqual([]);
  });
});

describe("Der tägliche Lauf", () => {
  test("nur mit dem Geheimnis von Vercel", async () => {
    expect((await run()).status).toBe(401);
    expect((await run("Bearer falsch")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await run("Bearer ")).status).toBe(401);
  });

  test("holt für alle sieben Tage, und eine kaputte Verbindung hält die anderen nicht auf", async () => {
    await connect();
    state.person = B;
    garmin.valid.push("schluessel-von-b");
    await connect("schluessel-von-b");
    await state.db.exec("truncate daily_metrics; update garmin_connections set last_try_at = null");
    // Vertauscht: Der Schlüssel von A liegt in der Zeile von B.
    await state.db.query("update garmin_connections set encrypted_key = $1 where person_id = $2", [lockKey(KEY, A), B]);
    garmin.asked = [];
    vi.setSystemTime(new Date(LATER));
    expect(await (await run(`Bearer ${CRON}`)).json()).toEqual({ done: 1, failed: 1 });
    expect(await saved()).toEqual(values(A));
    expect(pulses()).toBe(7);
    expect((await connections()).map(({ error }) => error)).toEqual([null, "KEY_UNREADABLE"]);
  });
});

test("Trennen löscht nur die eigene Verbindung und lässt die Werte stehen", async () => {
  await connect();
  state.person = B;
  await disconnectGarmin();
  expect(await connections()).toHaveLength(1);
  state.person = A;
  expect(await disconnectGarmin()).toEqual({ incomplete: false });
  expect(await connections()).toEqual([]);
  expect(await saved()).toEqual(values(A));
});
