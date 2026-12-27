import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { saveUsername } from "../../freunde/aktionen";
import { getCircle } from "../../freunde/daten";
import { createDatabase, restAs } from "../support/supabase";

// Erfundene Personen und Namen. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const FAILED = "Das hat nicht geklappt. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist.";

const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite, broken: false }));

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    // So sieht eine Weiterleitung von Next.js aus. Die Aktionen dürfen sie nicht als Störung schlucken.
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person, email: "a@example.test" };
  },
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        addresses.push(String(input));
        if (state.broken) return Response.json({ code: "PGRST000", message: "nicht erreichbar" }, { status: 503 });
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, init?.method ?? "GET", new URL(String(input)), body);
        return Response.json(data, { status });
      },
    },
  }),
}));

const logged: unknown[][] = [];
/** Adressen aller Abfragen an die Datenbank. Supabase führt sie in seinen Protokollen, Namen haben dort nichts verloren. */
const addresses: string[] = [];
const names = async () => (await state.db.query("select person_id, username from public.profiles order by person_id")).rows;

beforeAll(async () => {
  state.db = await createDatabase();
});
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate public.profiles");
  state.person = PERSON_A;
  state.broken = false;
  logged.length = 0;
  addresses.length = 0;
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(JSON.stringify([logged, addresses])).not.toMatch(/lea|jona/i);
});

test("Namen wählen und ändern, Leerzeichen am Rand und Großbuchstaben räumt die App auf", async () => {
  expect(await getCircle()).toEqual({ profile: null });
  expect(await saveUsername("  Lea_1 ")).toEqual({ name: "lea_1" });
  expect(await getCircle()).toMatchObject({ profile: { username: "lea_1" } });
  expect(await saveUsername("lea_2")).toEqual({ name: "lea_2" });
  expect(await names()).toEqual([{ person_id: PERSON_A, username: "lea_2" }]);
});

test("doppeltes Senden ist kein Fehler", async () => {
  expect(await Promise.all([saveUsername("lea_1"), saveUsername("lea_1")])).toEqual([{ name: "lea_1" }, { name: "lea_1" }]);
  expect(await names()).toHaveLength(1);
});

test("ein vergebener Name wird erklärt, der eigene bleibt", async () => {
  await saveUsername("lea_1");
  state.person = PERSON_B;
  await saveUsername("jona");
  expect(await saveUsername("LEA_1")).toEqual({ error: "Diesen Namen gibt es schon. Wähle einen anderen." });
  expect(await names()).toEqual([{ person_id: PERSON_A, username: "lea_1" }, { person_id: PERSON_B, username: "jona" }]);
});

test.each([["zu kurz", "le"], ["zu lang", "lea".repeat(7)], ["Umlaut", "leä"], ["Leerzeichen in der Mitte", "lea m"], ["leer", " "], ["kein Text", null], ["Objekt", { text: "lea" }]])(
  "nicht erlaubt: %s", async (_, wrong) => {
    expect(await saveUsername(wrong as string)).toEqual({ error: "Nimm 3 bis 20 Zeichen: a bis z, Ziffern und Unterstrich." });
    expect(await names()).toEqual([]);
    expect(addresses).toEqual([]);
  });

test("bei einer Störung steht da, was zu tun ist", async () => {
  state.broken = true;
  expect(await saveUsername("lea_1")).toEqual({ error: FAILED });
  await expect(getCircle()).rejects.toThrow("Freunde nicht lesbar: PGRST000");
});

test("ohne Anmeldung führt der Weg zur Anmeldung", async () => {
  state.person = "";
  await expect(saveUsername("lea_1")).rejects.toThrow("NEXT_REDIRECT");
});
