import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { deleteData } from "../../konto/daten-aktionen";
import { CONSENT_VERSION } from "../../konto/einwilligung";
import { getInvites, mayInvite } from "../../konto/zugang";
import { createInvite, giveConsent, register, revokeInvite } from "../../konto/zugang-aktionen";
import { allowInvites, createDatabase, restAs, supabaseFetch } from "../support/supabase";

// Erfundene Personen. Die Datenbank ist echtes Postgres mit den Regeln aus den Migrationen, die Verwaltung der Konten ist nachgestellt.
const [PERSON_A, PERSON_B] = ["a", "b"].map((end) => `00000000-0000-4000-8000-00000000000${end}`) as [string, string];
const PASSWORD = "ein-langes-erfundenes-passwort";
const FAILED = "Das hat nicht geklappt. Versuch es später noch einmal.";
const INVALID = "Dieser Code gilt nicht oder nicht mehr. Hast du dich damit schon registriert? Dann melde dich an.";

type Admin = (path: string, method: string, body: Record<string, unknown>) => Response | Promise<Response>;
const state = vi.hoisted(() => ({ person: "", marked: false, db: undefined as unknown as PGlite, broken: false, signIn: (): Response => Response.json({}), refreshed: 0 }));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person, email: "a@example.test", consent: true, marked: state.marked };
  },
  getAuthClient: async () => {
    const client = createClient("http://localhost:1", "sb_publishable_test", {
      auth: { persistSession: false },
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          if (url.pathname === "/auth/v1/token") return state.signIn();
          if (state.broken) return Response.json({ code: "PGRST000", message: "nicht erreichbar" }, { status: 503 });
          const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, init?.method ?? "GET", url, init?.body ? JSON.parse(String(init.body)) : {});
          return Response.json(data, { status });
        },
      },
    });
    client.auth.refreshSession = async () => {
      state.refreshed++;
      return { data: { session: null, user: null }, error: null };
    };
    return client;
  },
}));

const logged: unknown[][] = [];
const calls: { path: string; method: string; body: Record<string, unknown> }[] = [];
let admin: Admin;
const session = () => Response.json({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: PERSON_B } });
const refused = (status: number, error_code: string) => Response.json({ code: status, error_code, msg: "geheim@example.test" }, { status });

/** Wohin die Aktion weiterleitet. Bei Next.js ist auch das ein Fehler. */
const goesTo = async (action: Promise<unknown>) => {
  const said = await action.then((told) => told, (error: { digest?: string }) => error);
  return (said as { digest?: string }).digest?.split(";")[2] ?? said;
};
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const invite = async () => {
  const result = await createInvite();
  if ("error" in result) throw new Error(result.error);
  return result;
};
const signUp = (code: string, values: Record<string, string> = {}) => goesTo(register(form({ code, email: "lea@example.test", password: PASSWORD, ...values })));
const used = async () => (await state.db.query<{ used: boolean }>("select used_at is not null as used from public.invite_codes order by created_at")).rows.map((row) => row.used);

beforeAll(async () => {
  state.db = await createDatabase();
  await allowInvites(state.db, [PERSON_A]);
});
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate public.invite_codes, public.consents; delete from auth.users where email is null"); // ohne E-Mail sind nur die Konten, die ein Test selbst anlegt
  Object.assign(state, { person: PERSON_A, marked: false, broken: false, signIn: session, refreshed: 0 });
  admin = () => Response.json({ id: PERSON_B });
  logged.length = 0;
  calls.length = 0;
  vi.stubEnv("SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.stubEnv("REGISTRIERUNG", "offen");
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args));
  const database = supabaseFetch(state.db, "test-secret");
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const { pathname } = new URL(input);
    if (!pathname.startsWith("/auth/v1/admin/")) return database(input, init);
    if (new Headers(init.headers).get("apikey") !== "test-secret" || !init.signal) throw new Error("Aufruf ohne Schlüssel oder Zeitlimit");
    const call = { path: pathname.replace("/auth/v1/admin/", ""), method: init.method!, body: JSON.parse(String(init.body)) };
    calls.push(call);
    return admin(call.path, call.method, call.body);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  // Weder E-Mail noch Passwort noch Code dürfen ins Protokoll.
  expect(JSON.stringify(logged)).not.toMatch(/lea@|geheim@|erfundenes|[0-9A-Z]{4}-[0-9A-Z]{4}/);
});

describe("Registrierung", () => {
  test("mit gültigem Code entsteht ein bestätigtes Konto, angemeldet und ohne Einwilligung", async () => {
    const { code } = await invite();
    expect(await signUp(code.toLowerCase(), { email: " lea@example.test " })).toBe("/einwilligung");
    expect(calls).toEqual([{ path: "users", method: "POST", body: { email: "lea@example.test", password: PASSWORD, email_confirm: true } }]);
    expect(await used()).toEqual([true]);
  });

  test("derselbe Code gilt kein zweites Mal", async () => {
    const { code } = await invite();
    await signUp(code);
    expect(await signUp(code, { email: "jona@example.test" })).toMatchObject({ error: INVALID, field: "code", signIn: true });
    expect(calls).toHaveLength(1);
  });

  test("ohne gültigen Code entsteht nie ein Konto", async () => {
    expect(await signUp("7K3M-0000-ABCD-EFGH-JKMN")).toMatchObject({ error: INVALID });
    expect(await signUp("7K3M")).toMatchObject({ field: "code" });
    const { code } = await invite();
    await state.db.exec("update public.invite_codes set created_at = now() - interval '8 days', expires_at = now() - interval '1 day'");
    expect(await signUp(code)).toMatchObject({ error: INVALID });
    expect(calls).toEqual([]);
  });

  test.each([
    [{ email: "lea" }, "email"],
    [{ password: "zu-kurz-1234567" }, "password"],
    [{ password: "ä".repeat(37) }, "password"], // 37 Zeichen, aber 74 Bytes: Mehr als 72 wertet Supabase nicht aus.
  ])("ein Tippfehler kostet keinen Code: %o", async (values, field) => {
    const { code } = await invite();
    expect(await signUp(code, values)).toMatchObject({ field });
    expect(await used()).toEqual([false]);
    expect(calls).toEqual([]);
  });

  test("bei 20 Konten ist Schluss, der Code bleibt offen", async () => {
    const { code } = await invite();
    for (let n = 0; n < 20; n++) await state.db.query("insert into auth.users (id) values ($1)", [randomUUID()]);
    expect(await signUp(code)).toEqual({ error: "Gerade ist kein Platz für ein weiteres Konto frei. Dein Code bleibt gültig." });
    expect(await used()).toEqual([false]);
    expect(calls).toEqual([]);
  });

  test.each([
    [422, "email_exists", "Mit dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich damit an."],
    [422, "weak_password", "Dieses Passwort ist zu leicht zu erraten. Nimm ein anderes."],
    [400, "email_address_invalid", "Diese E-Mail-Adresse wird nicht angenommen. Prüfe die Schreibweise."],
    [429, "over_request_rate_limit", FAILED],
  ])("lehnt Supabase das Konto ab, ist der Code wieder frei: %i %s", async (status, reason, error) => {
    admin = () => refused(status, reason);
    const { code } = await invite();
    expect(await signUp(code)).toMatchObject({ error });
    expect(await used()).toEqual([false]);
    admin = () => Response.json({});
    expect(await signUp(code)).toBe("/einwilligung");
  });

  test("keine klare Antwort, aber das Konto gibt es: weiter wie sonst", async () => {
    admin = () => Promise.reject(new DOMException("Zeit abgelaufen", "TimeoutError"));
    const { code } = await invite();
    expect(await signUp(code)).toBe("/einwilligung");
    expect(await used()).toEqual([true]);
  });

  test("keine klare Antwort und kein Konto: Der Code ist wieder frei", async () => {
    admin = () => refused(500, "unexpected_failure");
    state.signIn = () => refused(400, "invalid_credentials");
    const { code } = await invite();
    expect(await signUp(code)).toEqual({ error: FAILED });
    expect(await used()).toEqual([false]);
  });

  test("bleibt offen, ob das Konto entstanden ist, gilt der Code als benutzt", async () => {
    admin = () => refused(500, "unexpected_failure");
    state.signIn = () => refused(429, "over_request_rate_limit");
    const { code } = await invite();
    expect(await signUp(code)).toEqual({ error: FAILED });
    expect(await used()).toEqual([true]);
  });

  test("das Konto ist da, nur das Anmelden scheitert: Das steht in der Meldung", async () => {
    state.signIn = () => refused(429, "over_request_rate_limit");
    const { code } = await invite();
    expect(await signUp(code)).toEqual({ error: "Dein Konto ist angelegt, nur das Anmelden hat nicht geklappt. Melde dich jetzt an.", signIn: true });
  });

  test.each(["", "ja"])("solange sie nicht geöffnet ist, geht nichts, auch nicht mit gültigem Code: „%s“", async (value) => {
    const { code } = await invite();
    vi.stubEnv("REGISTRIERUNG", value);
    const closed = { error: "Die Registrierung ist noch nicht geöffnet." };
    expect(await signUp(code)).toEqual(closed);
    expect(await createInvite()).toEqual(closed);
    expect(await used()).toEqual([false]);
    expect(calls).toEqual([]);
  });
});

describe("Einladungscodes", () => {
  test("gespeichert ist nur die Prüfsumme, angezeigt werden nur eigene offene", async () => {
    const { code, hash } = await invite();
    expect(JSON.stringify((await state.db.query("select * from public.invite_codes")).rows)).not.toContain(code.replaceAll("-", ""));
    expect(await getInvites()).toEqual([{ hash, created: expect.stringMatching(/Uhr$/), expires: expect.stringMatching(/Uhr$/) }]);
    state.person = PERSON_B;
    expect(await getInvites()).toEqual([]);
    state.person = PERSON_A;
    await signUp(code);
    expect(await getInvites()).toEqual([]);
  });

  test("nur wer in der Datenbank dafür eingetragen ist, und nur bei offener Registrierung", async () => {
    expect(await mayInvite()).toBe(true);
    state.person = PERSON_B;
    expect(await mayInvite()).toBe(false);
    expect(await createInvite()).toEqual({ error: "Einladen können nur Leandro und Justin." });
    expect(await used()).toEqual([]);
    state.person = PERSON_A;
    vi.stubEnv("REGISTRIERUNG", "zu");
    expect(await mayInvite()).toBe(false);
  });

  test("ist die Datenbank nicht erreichbar, fehlt nur der Weg zum Einladen", async () => {
    state.broken = true;
    expect(await mayInvite()).toBe(false);
    state.broken = false;
    // Auch wenn gar keine Antwort kommt.
    vi.spyOn(globalThis, "setTimeout").mockImplementationOnce((run) => (queueMicrotask(run as () => void), 0 as unknown as NodeJS.Timeout));
    expect(await mayInvite()).toBe(false);
  });

  test("höchstens fünf offene, nach dem Zurückziehen geht wieder einer", async () => {
    const codes = [];
    for (let n = 0; n < 5; n++) codes.push(await invite());
    expect(await createInvite()).toEqual({ error: "Mehr als fünf offene Codes gehen nicht. Ziehe einen zurück oder warte, bis einer abläuft." });
    expect(await revokeInvite(form({ hash: codes[0]!.hash }))).toEqual({ revoked: true });
    expect(await signUp(codes[0]!.code)).toMatchObject({ error: INVALID });
    await invite();
  });

  test("zurückziehen geht nicht bei fremden, benutzten und erfundenen", async () => {
    const { code, hash } = await invite();
    const gone = { error: "Diesen Code gibt es nicht mehr, oder er ist schon benutzt." };
    state.person = PERSON_B;
    expect(await revokeInvite(form({ hash }))).toEqual(gone);
    state.person = PERSON_A;
    await signUp(code);
    expect(await revokeInvite(form({ hash }))).toEqual(gone);
    expect(await used()).toEqual([true]);
  });

  test("ohne Anmeldung führt alles zur Anmeldung, eine Störung wird erklärt", async () => {
    state.broken = true;
    expect(await createInvite()).toEqual({ error: FAILED });
    state.person = "";
    expect(await goesTo(createInvite())).toBe("/anmelden");
    expect(await goesTo(revokeInvite(form({ hash: "x" })))).toBe("/anmelden");
  });
});

describe("Einwilligung", () => {
  const agreed = { version: CONSENT_VERSION, age: "on", consent: "on" };
  const consents = async () => (await state.db.query<{ person_id: string; version: string; agreed_at: Date }>("select * from public.consents")).rows;

  test("speichert Fassung und Zeitpunkt und vermerkt sie in der Anmeldung", async () => {
    expect(await goesTo(giveConsent(form(agreed)))).toBe("/");
    expect(await consents()).toEqual([{ person_id: PERSON_A, version: CONSENT_VERSION, agreed_at: expect.any(Date) }]);
    expect(calls).toEqual([{ path: `users/${PERSON_A}`, method: "PUT", body: { app_metadata: { consent: CONSENT_VERSION } } }]);
    expect(state.refreshed).toBe(1);
  });

  test("doppelt gesendet zählt der erste Zeitpunkt", async () => {
    await goesTo(giveConsent(form(agreed)));
    const before = await consents();
    expect(await goesTo(giveConsent(form(agreed)))).toBe("/");
    expect(await consents()).toEqual(before);
  });

  test.each([{ age: "" }, { consent: "" }, { version: "2026-01-01" }])("fehlt etwas oder ist der Text veraltet, gilt sie nicht: %o", async (wrong) => {
    expect(await giveConsent(form({ ...agreed, ...wrong }))).toEqual({ error: expect.any(String) });
    expect(await consents()).toEqual([]);
    expect(calls).toEqual([]);
  });

  test("scheitert der Vermerk, lässt es sich wiederholen", async () => {
    admin = () => refused(503, "unexpected_failure");
    expect(await giveConsent(form(agreed))).toEqual({ error: FAILED });
    admin = () => Response.json({});
    expect(await goesTo(giveConsent(form(agreed)))).toBe("/");
  });

  test("„Alle Daten löschen“ nimmt Einwilligung und Codes mit", async () => {
    await goesTo(giveConsent(form(agreed)));
    await invite();
    calls.length = 0;
    expect(await deleteData(form({ word: "löschen" }))).toEqual({ done: true });
    expect(await consents()).toEqual([]);
    expect(await used()).toEqual([]);
    expect(calls).toEqual([{ path: `users/${PERSON_A}`, method: "PUT", body: { app_metadata: { consent: null } } }]);
  });

  test("vor der Freischaltung löscht es wie bisher, ohne Verwaltung der Konten und ohne neue Anmeldung", async () => {
    vi.stubEnv("REGISTRIERUNG", "");
    admin = () => refused(503, "unexpected_failure");
    expect(await deleteData(form({ word: "löschen" }))).toEqual({ done: true });
    expect(calls).toEqual([]);
    expect(state.refreshed).toBe(0);
  });

  test("ein Vermerk von früher verschwindet beim Löschen auch, wenn die App gerade nicht danach fragt", async () => {
    vi.stubEnv("REGISTRIERUNG", "");
    state.marked = true;
    expect(await deleteData(form({ word: "löschen" }))).toEqual({ done: true });
    expect(calls).toEqual([{ path: `users/${PERSON_A}`, method: "PUT", body: { app_metadata: { consent: null } } }]);
  });

  test("scheitert das Löschen, ist noch alles da", async () => {
    await goesTo(giveConsent(form(agreed)));
    admin = () => refused(503, "unexpected_failure");
    expect(await deleteData(form({ word: "löschen" }))).toEqual({ error: FAILED });
    expect(await consents()).toHaveLength(1);
  });
});
