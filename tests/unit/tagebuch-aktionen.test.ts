import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { record } from "../../tagebuch/aktionen";
import type { Change } from "../../tagebuch/eingabe";
import { createDatabase, restAs } from "../support/supabase";

// Erfundene Personen und Werte. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const SAUNA = "00000000-0000-4000-8000-0000000000f1";
const DAY = "2026-01-15";
const NOW = new Date(`${DAY}T12:00:00Z`);
const FAILED = { error: "Das hat nicht geklappt. Versuch es später noch einmal." };
const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

type Failure = { method: string; table?: string; after?: boolean; code?: string };
const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite, fail: null as Failure | null }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person, email: "a@example.test" };
  },
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        const broken = state.fail?.method === method ? state.fail : null;
        if (broken) state.fail = null; // Nur einmal, danach geht es wieder.
        const refused = Response.json({ code: broken?.code ?? "PGRST000", message: "erfunden" }, { status: 400 });
        if (broken && !broken.after) return refused;
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, method, new URL(String(input)), body);
        return broken ? refused : Response.json(data, { status });
      },
    },
  }),
}));

/** Eine Eingabe um diese Uhrzeit in UTC. In Berlin ist es eine Stunde später. */
const send = (number: number, time: string, change: Change | object, owner = PERSON_A) =>
  record(owner, { id: id(number), day: DAY, at: `${DAY}T${time}:00.000Z`, timeZone: "Europe/Berlin", ...change });
const rate = (value: number | null) => ({ kind: "rate", scale: "mood", value });
const espresso = { kind: "add", what: "caffeine_mg", amount: 80, drink: "Espresso" };
const rows = async (columns = "id, person_id, occurred_at, mood, caffeine_mg, drink, note") =>
  (await state.db.query<Record<string, unknown>>(`select ${columns} from public.entries order by person_id, occurred_at, id`)).rows;
const DONE = { done: true, savedAt: NOW.getTime() };

beforeAll(async () => {
  state.db = await createDatabase();
});
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate public.entries, public.entry_fields");
  await state.db.query("insert into public.entries (id, person_id, occurred_at, time_zone, mood, caffeine_mg, note) values ($1, $2, $3, 'Europe/Berlin', 5, 200, 'fremd')", [id(500), PERSON_B, `${DAY}T07:00:00Z`]);
  await state.db.query("insert into public.entry_fields (id, person_id, name, type) values ($1, $2, 'Sauna', 'boolean')", [SAUNA, PERSON_A]);
  state.person = PERSON_A;
  state.fail = null;
  vi.mocked(refresh).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const foreign = { id: id(500), person_id: PERSON_B, occurred_at: new Date(`${DAY}T07:00:00Z`), mood: 5, caffeine_mg: 200, drink: null, note: "fremd" };
const own = (number: number, time: string, values: object) => ({ id: id(number), person_id: PERSON_A, occurred_at: new Date(`${DAY}T${time}:00Z`), mood: null, caffeine_mg: null, drink: null, note: null, ...values });

test("gespeichert wird zum Zeitpunkt des Tippens, die Seite lädt den neuen Stand", async () => {
  expect(await send(1, "07:10", espresso)).toEqual(DONE);
  expect(await rows()).toEqual([own(1, "07:10", { caffeine_mg: 80, drink: "Espresso" }), foreign]);
  expect(refresh).toHaveBeenCalledOnce();
});

test("zweimal gesendet, auch gleichzeitig, ergibt eine Zeile", async () => {
  expect(await Promise.all([send(1, "07:10", espresso), send(1, "07:10", espresso)])).toEqual([DONE, DONE]);
  expect(await send(1, "07:10", espresso)).toEqual(DONE);
  expect(await rows()).toEqual([own(1, "07:10", { caffeine_mg: 80, drink: "Espresso" }), foreign]);
});

test("ging nur die Antwort verloren, ändert der zweite Versuch nichts mehr", async () => {
  state.fail = { method: "POST", after: true };
  expect(await send(1, "07:10", rate(4))).toEqual(FAILED);
  expect(await send(1, "07:10", rate(4))).toEqual(DONE);
  expect(await rows()).toEqual([own(1, "07:10", { mood: 4 }), foreign]);
});

test("berichtigen innerhalb von zehn Minuten ändert die Zeile, danach entsteht eine neue", async () => {
  await send(1, "07:10", rate(4));
  await send(2, "07:20", rate(3));
  expect(await rows()).toEqual([own(1, "07:10", { mood: 3 }), foreign]);
  await send(3, "07:21", rate(2));
  expect(await rows()).toEqual([own(1, "07:10", { mood: 3 }), own(3, "07:21", { mood: 2 }), foreign]);
});

test("abwählen leert alle Zeilen des eigenen Tages. Bricht es mittendrin ab, hilft ein zweiter Versuch", async () => {
  await send(1, "07:10", rate(4));
  await send(2, "08:10", rate(3));
  await send(3, "08:15", { kind: "note", text: "bleibt" });
  await state.db.query("update public.entries set mood = 2 where id = $1", [id(3)]);
  state.fail = { method: "PATCH" };
  expect(await send(4, "09:00", rate(null))).toEqual(FAILED);
  expect(await rows("id, mood")).toEqual([{ id: id(3), mood: 2 }, { id: id(500), mood: 5 }]);
  expect(await send(4, "09:00", rate(null))).toEqual(DONE);
  expect(await rows()).toEqual([own(3, "08:15", { note: "bleibt" }), foreign]);
});

test("an die Zeilen eines anderen Kontos kommt niemand, auch nicht mit ihrer Kennung", async () => {
  const before = await rows("*");
  for (const change of [
    { kind: "amount", target: id(500), what: "caffeine_mg", amount: 1 }, { kind: "time", target: id(500), what: "caffeine_mg", time: "06:00" },
  ]) expect(await send(1, "09:00", change)).toEqual({ error: "Den Eintrag gibt es nicht mehr.", final: "input" });
  for (const change of [{ kind: "amount", target: id(500), what: "caffeine_mg", amount: null }, rate(null), { kind: "note", text: "" }, { kind: "total", amount: null }]) expect(await send(2, "09:00", change)).toEqual(DONE);
  await send(500, "09:00", rate(1));
  expect(await rows("*")).toEqual(before);
  expect(await send(3, "09:00", { kind: "field", field: id(77), value: true })).toEqual({ error: expect.stringContaining("Feld gibt es nicht mehr"), final: "input" });
});

test("ist inzwischen ein anderes Konto angemeldet, landet nichts darin", async () => {
  state.person = PERSON_B;
  expect(await send(1, "07:10", espresso, PERSON_A)).toEqual({ error: expect.stringContaining("anderes Konto"), final: "all" });
  expect(await rows()).toEqual([foreign]);
  expect(refresh).not.toHaveBeenCalled();
});

test("die Person kommt aus der Anmeldung, nie aus der Eingabe", async () => {
  await send(1, "07:10", { ...espresso, person_id: PERSON_B, occurred_at: "2020-01-01T00:00:00Z", mood: 1 });
  expect(await rows()).toEqual([own(1, "07:10", { caffeine_mg: 80, drink: "Espresso" }), foreign]);
});

test("Zeiten in der Zukunft und Unsinn lehnt der Server selbst ab, ohne neuen Versuch", async () => {
  expect(await send(1, "12:06", espresso)).toEqual({ error: expect.stringContaining("Uhr"), final: "input" });
  expect(await send(1, "07:10", { ...espresso, day: "2026-01-16" })).toEqual({ error: expect.stringContaining("Zukunft"), final: "input" });
  expect(await record(PERSON_A, null)).toMatchObject({ final: "input" });
  expect(await rows()).toEqual([foreign]);
});

test("eigene Felder prüft der Server gegen die eigenen", async () => {
  expect(await send(1, "07:10", { kind: "field", field: SAUNA, value: true })).toEqual(DONE);
  expect(await send(2, "07:15", { kind: "field", field: SAUNA, value: false })).toEqual(DONE);
  expect(await rows("id, custom")).toEqual([{ id: id(1), custom: { [SAUNA]: false } }, { id: id(500), custom: {} }]);
});

test("was die Datenbank ablehnt, hält die Folgenden nicht auf. Eine Störung lohnt einen neuen Versuch", async () => {
  state.fail = { method: "POST", code: "23514" };
  expect(await send(1, "07:10", espresso)).toEqual({ error: "Das lässt sich so nicht speichern.", final: "input" });
  state.fail = { method: "GET" };
  expect(await send(1, "07:10", espresso)).toEqual(FAILED);
  expect(refresh).not.toHaveBeenCalled();
});

test("leeren zwei Geräte zugleich dieselbe Zeile, geht keine der beiden Eingaben verloren", async () => {
  await state.db.query("insert into public.entries (id, person_id, occurred_at, time_zone, mood, caffeine_mg) values ($1, $2, $3, 'Europe/Berlin', 4, 90)", [id(1), PERSON_A, `${DAY}T07:00:00Z`]);
  expect(await Promise.all([send(2, "11:59", rate(null)), send(3, "11:59", { kind: "amount", target: id(1), what: "caffeine_mg", amount: null })])).toEqual([DONE, DONE]);
  expect(await rows()).toEqual([foreign]);
});

test("was lange gewartet hat, verdrängt keinen späteren Wert", async () => {
  await send(1, "10:00", rate(2));
  await send(2, "09:52", rate(5));
  await send(3, "09:55", rate(null));
  expect(await rows()).toEqual([own(1, "10:00", { mood: 2 }), foreign]);
});

test("ohne Anmeldung geht es zur Anmeldung", async () => {
  state.person = "";
  await expect(send(1, "07:10", espresso)).rejects.toThrow("NEXT_REDIRECT");
  expect(await rows()).toEqual([foreign]);
});

test("ein Tag am Rand der Zeitzonen wird ganz gelesen", async () => {
  // Auf Kiritimati (UTC+14) beginnt der 15. schon am 14. um 10 Uhr UTC, auf den Baker-Inseln (UTC−12) endet er am 16. um 12 Uhr UTC.
  await state.db.query("insert into public.entries (id, person_id, occurred_at, time_zone, mood) values ($1, $3, '2026-01-14T10:00:00Z', 'Pacific/Kiritimati', 1), ($2, $3, '2026-01-16T11:59:59Z', 'Etc/GMT+12', 2)", [id(1), id(2), PERSON_A]);
  expect(await send(3, "12:00", rate(null))).toEqual(DONE);
  expect(await rows("id")).toEqual([{ id: id(500) }]);
});
