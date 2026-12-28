import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { deleteAccount } from "../../konto/daten-aktionen";

// Was die Datenbank dabei löscht, prüft zugriffsrechte.test.ts. Hier geht es darum, was die Person erfährt und wann überhaupt gelöscht wird.
const state = vi.hoisted(() => ({ signedIn: true, login: { error: null as object | null }, answer: { error: null as object | null }, steps: [] as string[], jar: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => state.jar.map((name) => ({ name })), delete: (name: string) => void (state.jar = state.jar.filter((other) => other !== name)), set: (name: string, value: string) => void state.jar.push(`${name}=${value}`) }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.signedIn) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: "a", email: "lea@example.test", consent: false, marked: false };
  },
  getAuthClient: async () => ({
    auth: { signInWithPassword: async ({ email, password }: Record<string, string>) => (state.steps.push(`${email} ${password}`), state.login) },
    rpc: async (name: string) => (state.steps.push(name), state.answer),
  }),
}));

const logged: unknown[][] = [];
const UNCLEAR = "Es kam keine Antwort. Versuch es noch einmal. Kommst du dabei zur Anmeldung oder gilt dein Passwort nicht mehr, ist dein Konto schon gelöscht.";
const FAILED = "Das hat nicht geklappt. Versuch es später noch einmal.";
const run = async (password?: string, shown = "lea@example.test") => {
  const form = new FormData();
  form.set("username", shown);
  if (password !== undefined) form.set("password", password);
  const said = await deleteAccount(form).catch((error: { digest?: string }) => error);
  return (said as { digest?: string }).digest?.split(";")[2] ?? said;
};

beforeEach(() => {
  Object.assign(state, { signedIn: true, login: { error: null }, answer: { error: null }, steps: [], jar: ["sb-test-auth-token.0", "sb-test-auth-token.1", "anderes"] });
  logged.length = 0;
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(JSON.stringify(logged)).not.toMatch(/lea@|geheim/);
});

test("richtiges Passwort: gelöscht, abgemeldet, weiter zur Anmeldung", async () => {
  expect(await run("geheim")).toBe("/anmelden");
  expect(state.steps).toEqual(["lea@example.test geheim", "delete_my_account"]);
  expect(state.jar).toEqual(["anderes", "konto-geloescht=a", "konto-beendet=a"]);
});

test("steht auf der Seite ein anderes Konto, wird nicht einmal das Passwort geprüft", async () => {
  expect(await run("geheim", "jona@example.test")).toEqual({ error: "Hier ist inzwischen ein anderes Konto angemeldet. Lade die Seite neu." });
  expect(state.steps).toEqual([]);
  expect(state.jar).toHaveLength(3);
});

test.each([
  ["falsches Passwort", { code: "invalid_credentials", status: 400 }, "Das Passwort stimmt nicht."],
  ["kein Passwort", { code: "validation_failed", status: 400 }, "Das Passwort stimmt nicht."],
  ["zu viele Versuche", { code: "over_request_rate_limit", status: 429 }, "Zu viele Versuche. Warte ein paar Minuten."],
  ["Störung", { code: "unexpected_failure", status: 500 }, FAILED],
])("ohne bestätigtes Passwort wird nichts gelöscht: %s", async (_, error, message) => {
  state.login = { error };
  expect(await run()).toEqual({ error: message });
  expect(state.steps).toEqual(["lea@example.test "]);
  expect(state.jar).toHaveLength(3);
});

test.each([
  ["die Datenbank lehnt ab, etwa weil ihre Datei noch nicht gelaufen ist", { code: "PGRST202" }, FAILED],
  ["die Antwort geht verloren", { code: "", message: "TimeoutError" }, UNCLEAR],
])("Scheitern wird nie als gelöscht gemeldet: %s", async (_, error, message) => {
  state.answer = { error };
  expect(await run("geheim")).toEqual({ error: message });
  expect(state.jar).toHaveLength(3);
});

test("ohne Anmeldung geht es nur zur Anmeldung", async () => {
  state.signedIn = false;
  expect(await run("geheim")).toBe("/anmelden");
  expect(state.steps).toEqual([]);
});
