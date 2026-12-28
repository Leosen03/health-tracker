import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { GET } from "../../app/api/status/route";
import { createDatabase, supabaseFetch } from "../support/supabase";

const SUPABASE = "https://test.supabase.co";
let db: PGlite;
let auth: () => Response | Promise<Response>;
let database: typeof fetch;

beforeAll(async () => {
  db = await createDatabase();
});
afterAll(() => db.close());
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", SUPABASE);
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-publishable");
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth = () => Response.json({ disable_signup: true });
  database = supabaseFetch(db, "test-secret");
  vi.stubGlobal("fetch", (async (input, init) => {
    if (!init?.signal) throw new Error("Aufruf ohne Zeitlimit");
    if (String(input) !== `${SUPABASE}/auth/v1/settings`) return database(input, init);
    expect(new Headers(init.headers).get("apikey")).toBe("test-publishable");
    return auth();
  }) as typeof fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ask = async () => {
  const response = await GET();
  return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() };
};
const refuse = () => { throw new TypeError("fetch failed: https://test.supabase.co"); };

test("antworten Datenbank und Anmeldung, läuft die App, und Vercel merkt sich das eine Minute", async () => {
  expect(await ask()).toEqual({ status: 200, cache: "public, max-age=0, s-maxage=60", body: { status: "ok", failing: [] } });
  expect(console.error).not.toHaveBeenCalled();
});

test.each<[string, string[], () => void]>([
  ["Datenbank antwortet mit Fehler", ["database"], () => { database = async () => new Response("geheimer Text", { status: 500 }); }],
  ["Datenbank ist nicht erreichbar", ["database"], () => { database = refuse; }],
  ["Anmeldung antwortet mit Fehler", ["auth"], () => { auth = () => new Response("geheimer Text", { status: 503 }); }],
  ["Anmeldung ist nicht erreichbar", ["auth"], () => { auth = refuse; }],
  ["beides fehlt", ["database", "auth"], () => { database = refuse; auth = refuse; }],
  ["nichts ist eingerichtet", ["database", "auth"], () => { vi.stubEnv("SUPABASE_URL", ""); }],
])("%s: gestört, nie gemerkt, und die Antwort nennt nur den Teil", async (_, failing, breakIt) => {
  breakIt();
  expect(await ask()).toEqual({ status: 503, cache: "no-store", body: { status: "down", failing } });
  expect(console.error).toHaveBeenCalledTimes(failing.length);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/geheim|supabase\.co|test-/);
});
