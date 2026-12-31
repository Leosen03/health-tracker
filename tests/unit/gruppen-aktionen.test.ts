import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type GroupMetric, allMetrics } from "../../freigaben/messwerte";
import { answerFriend, askFriend, saveUsername } from "../../freunde/aktionen";
import { getCircle } from "../../freunde/daten";
import { answerInvite, createGroup, inviteFriend, leaveGroup, removeMember, renameGroup, withdrawInvite } from "../../freunde/gruppen-aktionen";
import { isGroupName } from "../../freunde/gruppenname";
import { addAccounts, createDatabase, restAs } from "../support/supabase";

// Erfundene Personen und Namen. Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen.
const [PERSON_A, PERSON_B, PERSON_C] = ["a", "b", "c"].map((end) => `00000000-0000-4000-8000-00000000000${end}`) as [string, string, string];
const FAILED = "Das hat nicht geklappt. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist.";
const CHANGED = "Das geht nicht mehr. Hier steht der aktuelle Stand.";
const GONE = "Die Einladung hat sich geändert. Hier steht der aktuelle Stand.";

const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite, broken: false, addresses: [] as string[] }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person, email: "a@example.test" };
  },
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        state.addresses.push(String(input));
        if (state.broken) return Response.json({ code: "PGRST000", message: "nicht erreichbar" }, { status: 503 });
        const { status, data } = await restAs(state.db, { sub: state.person, role: "authenticated", aal: "aal1" }, init?.method ?? "GET", new URL(String(input)), init?.body ? JSON.parse(String(init.body)) : {});
        return Response.json(data, { status });
      },
    },
  }),
}));

const logged: unknown[][] = [];
/** Wohin die Aktion weiterleitet. Bei Next.js ist auch das ein Fehler. */
const goesTo = async (action: Promise<unknown>) => {
  const said = await action.then((told) => told, (error: { digest?: string }) => error);
  return (said as { digest?: string }).digest?.split(";")[2] ?? said;
};
const as = async <T>(person: string, run: () => Promise<T>) => {
  state.person = person;
  return run();
};
const ids: Record<string, string> = {};
const befriend = async (a: string, b: string) => {
  await as(a, () => askFriend(ids[b]!));
  await as(b, () => answerFriend(ids[a]!, true));
};
const groups = async () => (await state.db.query("select id, name, metrics from public.groups order by name")).rows;
/** A gründet eine Gruppe und lädt B ein. */
const invited = async (metrics: GroupMetric[] = ["steps", "weight"]) => {
  const id = randomUUID();
  await as(PERSON_A, () => goesTo(createGroup(id, "Lauftreff", metrics)));
  expect(await inviteFriend(id, ids[PERSON_B]!)).toEqual({ said: "Die Einladung ist verschickt." });
  return id;
};

beforeAll(async () => void (state.db = await createDatabase()));
afterAll(() => state.db.close());
beforeEach(async () => {
  await state.db.exec("truncate public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items");
  state.broken = false;
  logged.length = 0;
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args));
  for (const [person, name] of [[PERSON_A, "lea_1"], [PERSON_B, "jona"], [PERSON_C, "mika"]] as const) {
    await as(person, () => saveUsername(name));
    ids[person] = (await getCircle()).profile!.id;
  }
  await befriend(PERSON_A, PERSON_B);
  state.addresses.length = 0;
  state.person = PERSON_A;
});
afterEach(() => {
  vi.restoreAllMocks();
  // Weder Namen von Personen noch von Gruppen gehören in Protokolle oder Adressen.
  expect(JSON.stringify([logged, state.addresses])).not.toMatch(/lea_|jona|mika|lauftreff/i);
});

test("gründen: aufgeräumter Name, feste Messwerte, danach öffnet sich die Gruppe", async () => {
  const id = randomUUID();
  expect(await goesTo(createGroup(id, "  Lauftreff ", ["weight", "steps"]))).toBe(`/wir/gruppe/${id}`);
  expect(await groups()).toEqual([{ id, name: "Lauftreff", metrics: ["steps", "weight"] }]);
  // Noch einmal gesendet, etwa nach einer verlorenen Antwort: dieselbe Gruppe.
  expect(await goesTo(createGroup(id, "Lauftreff", ["steps", "weight"]))).toBe(`/wir/gruppe/${id}`);
  expect(await groups()).toHaveLength(1);
});

test("die App kennt genau die Messwerte der Datenbank, in derselben Reihenfolge", async () => {
  await goesTo(createGroup(randomUUID(), "Alles", [...allMetrics].reverse()));
  expect((await getCircle()).groups[0]!.metrics).toEqual(allMetrics);
});

test("gründen: ohne Namen, ohne Messwert oder mit Unsinn entsteht nichts", async () => {
  const id = randomUUID();
  const name = { error: "Gib der Gruppe einen Namen mit höchstens 40 Zeichen." };
  for (const wrong of ["", "   ", "x".repeat(41), "a\nb", "a\u202eb", null as unknown as string]) expect(await createGroup(id, wrong, ["steps"])).toEqual(name);
  expect(await createGroup(id, "Lauftreff", [])).toEqual({ error: "Wähle mindestens einen Messwert." });
  for (const wrong of [["mood"], ["steps", "steps"], ["toString"], "steps", null]) expect(await createGroup(id, "Lauftreff", wrong as GroupMetric[])).toEqual({ error: FAILED });
  expect(state.addresses).toEqual([]);
  expect(await createGroup("keine-kennung", "Lauftreff", ["steps"])).toMatchObject({ error: expect.stringContaining("Doppelt entsteht") });
  expect(state.addresses).toEqual([]);
  await state.db.query("delete from public.profiles where person_id = $1", [PERSON_A]);
  expect(await createGroup(id, "Lauftreff", ["steps"])).toEqual({ error: "Wähle zuerst einen Benutzernamen." });
  expect(await groups()).toEqual([]);
});

test("App und Datenbank erlauben dieselben Gruppennamen", async () => {
  const names = ["a", "Lauf & Gym 💪", "💪".repeat(40), "💪".repeat(41), "x".repeat(40), "x".repeat(41), "", " a", "a ", "a\u00a0", "\u2003a", "a\tb", "a\u0085b", "a\u200eb", "a\u061cb", "a\u2066b", "a\u2028b", "a\u200db", "a\ufeff", "\ufeffa", "a  b",
    "\u200b", "\u200d", "\u2060", "\u00ad", "\u3164", "\u200b \u3164\u00ad\u2060", "\u200ba\u200b", "\u{1f468}\u200d\u{1f469}"];
  for (const name of names) {
    const inDatabase = await state.db.query("insert into public.groups (id, name, metrics) values ($1, $2, '{steps}')", [randomUUID(), name]).then(() => true, () => false);
    // Was die Datenbank ablehnt, darf die App nicht durchlassen: Sonst gäbe es statt der Erklärung eine Störung.
    if (!inDatabase) expect([name, isGroupName(name)]).toEqual([name, false]);
    else if (name === name.trim()) expect([name, isGroupName(name)]).toEqual([name, true]);
  }
  // Dasselbe für jedes einzelne Zeichen, das es gibt. Die App fragt Unicode, welche unsichtbar sind, die Datenbank hat eine Liste.
  const { rows: [rule] } = await state.db.query<{ text: string }>("select pg_get_expr(conbin, conrelid) as text from pg_constraint where conrelid = 'public.groups'::regclass and conname = 'groups_name_check'");
  const { rows } = await state.db.query<{ code: number }>(`select code from (select code, chr(code) as name from generate_series(1, 1114111) code where code not between 55296 and 57343) one where not ${rule!.text}`);
  const refused = new Set(rows.map(({ code }) => code));
  const codes = Array.from({ length: 1_114_111 }, (_, index) => index + 1).filter((code) => code < 0xd800 || code > 0xdfff);
  expect(codes.filter((code) => isGroupName(String.fromCodePoint(code)) === refused.has(code))).toEqual([]);
});

test("einladen und beitreten zu genau den gezeigten Messwerten", async () => {
  const id = await invited();
  expect(await inviteFriend(id, ids[PERSON_B]!)).toEqual({ said: "Die Einladung ist verschickt." });
  expect(await inviteFriend(id, ids[PERSON_C]!)).toEqual({ error: "Einladen kannst du nur Freunde." });
  state.person = PERSON_B;
  expect((await getCircle()).invitations).toMatchObject([{ id, name: "Lauftreff", metrics: ["steps", "weight"], by: "lea_1", open: 0 }]);
  expect(await answerInvite(id, true, ["steps"])).toEqual({ error: GONE });
  expect((await getCircle()).groups).toEqual([]);
  expect(await goesTo(answerInvite(id, true, ["weight", "steps"]))).toBe(`/wir/gruppe/${id}`);
  expect((await getCircle()).groups).toMatchObject([{ id, lead: false }]);
  state.person = PERSON_A;
  expect(await inviteFriend(id, ids[PERSON_B]!)).toEqual({ said: "Diese Person ist schon dabei." });
});

test("ablehnen und zurückgezogene Einladung", async () => {
  const id = await invited();
  expect(await as(PERSON_B, () => goesTo(answerInvite(id, false, [])))).toBe("/wir");
  await as(PERSON_A, () => inviteFriend(id, ids[PERSON_B]!));
  expect(await withdrawInvite(id, ids[PERSON_B]!)).toEqual({ said: "Die Einladung ist zurückgezogen." });
  // Doppeltes Tippen ist kein Fehler. Wer die Gruppe nicht leitet, ändert nichts.
  expect(await removeMember(id, ids[PERSON_B]!)).toEqual({ said: "Die Person ist nicht mehr in der Gruppe." });
  expect(await as(PERSON_B, () => removeMember(id, ids[PERSON_A]!))).toEqual({ error: CHANGED });
  expect(await as(PERSON_B, () => answerInvite(id, true, ["steps", "weight"]))).toEqual({ error: GONE });
});

test("volle Gruppe, umbenennen und austreten", async () => {
  const id = await invited();
  await befriend(PERSON_A, PERSON_C);
  await addAccounts(state.db, ["00000000-0000-4000-8000-000000000113", "00000000-0000-4000-8000-000000000114"]);
  await state.db.query("insert into public.profiles (person_id, id, username) select ('00000000-0000-4000-8000-0000000001' || n)::uuid, gen_random_uuid(), 'viele_' || n from generate_series(13, 14) n");
  await state.db.query("insert into public.group_members (group_id, person_id, slot, joined_at) select $1, ('00000000-0000-4000-8000-0000000001' || n)::uuid, n - 10, now() from generate_series(13, 14) n", [id]);
  expect(await as(PERSON_A, () => inviteFriend(id, ids[PERSON_C]!))).toEqual({ error: "Alle vier Plätze sind belegt. Offene Einladungen zählen mit." });
  expect(await renameGroup(id, " Kraftraum ")).toEqual({ said: "Gespeichert." });
  expect(await renameGroup(id, " ")).toEqual({ error: "Gib der Gruppe einen Namen mit höchstens 40 Zeichen." });
  await as(PERSON_B, () => goesTo(answerInvite(id, true, ["steps", "weight"])));
  expect(await renameGroup(id, "Gekapert")).toEqual({ error: "Umbenennen kann nur, wer die Gruppe leitet." });
  expect(await groups()).toMatchObject([{ name: "Kraftraum" }]);
  expect(await goesTo(leaveGroup(id))).toBe("/wir");
  expect((await getCircle()).groups).toEqual([]);
  expect(await inviteFriend(id, ids[PERSON_A]!)).toEqual({ error: CHANGED });
});

test("Unsinn aus dem Browser erreicht die Datenbank nicht", async () => {
  const id = randomUUID();
  for (const wrong of ["", "lea", null, { id: 1 }] as string[]) {
    for (const attempt of [inviteFriend(wrong, id), inviteFriend(id, wrong), removeMember(wrong, id), removeMember(id, wrong), answerInvite(wrong, true, ["steps"]), leaveGroup(wrong), renameGroup(wrong, "Neu")]) expect(await attempt).toEqual({ error: FAILED });
  }
  expect(await answerInvite(id, "ja" as unknown as boolean, ["steps"])).toEqual({ error: FAILED });
  expect(await answerInvite(id, true, "steps" as unknown as GroupMetric[])).toEqual({ error: FAILED });
  expect(state.addresses).toEqual([]);
});

test("Störung und abgelaufene Anmeldung", async () => {
  const id = randomUUID();
  state.broken = true;
  for (const attempt of [inviteFriend(id, id), removeMember(id, id), answerInvite(id, true, ["steps"]), leaveGroup(id), renameGroup(id, "Neu")]) expect(await attempt).toEqual({ error: FAILED });
  expect(await createGroup(id, "Lauftreff", ["steps"])).toEqual({ error: "Das hat nicht geklappt. Versuch es noch einmal. Doppelt entsteht die Gruppe dabei nicht." });
  state.person = "";
  expect(await goesTo(leaveGroup(id))).toBe("/anmelden");
});

test("an den Grenzen nennt die App den Grund, statt eine Störung zu melden", async () => {
  for (let n = 0; n < 10; n++) expect(await goesTo(createGroup(randomUUID(), "Lauftreff", ["steps"]))).toMatch(/^\/wir\/gruppe\//);
  const elfte = { error: "Mehr als zehn Gruppen gehen nicht. Tritt zuerst aus einer aus." };
  expect(await createGroup(randomUUID(), "Lauftreff", ["steps"])).toEqual(elfte);
  const id = randomUUID();
  await as(PERSON_B, () => goesTo(createGroup(id, "Lauftreff", ["steps"])));
  await as(PERSON_B, () => inviteFriend(id, ids[PERSON_A]!));
  expect(await as(PERSON_A, () => answerInvite(id, true, ["steps"]))).toEqual(elfte);
  expect(logged).toEqual([]);
});

test("bei der 21. offenen Einladung nennt die App den Grund", async () => {
  for (let n = 0; n < 10; n++) await goesTo(createGroup(randomUUID(), "Lauftreff", ["steps"]));
  const PERSON_D = PERSON_A.replace(/a$/, "d");
  await state.db.query("insert into public.profiles (person_id, id, username) values ($1, $2, 'dora')", [PERSON_D, randomUUID()]);
  // C und D sind in allen zehn Gruppen eingeladen, eingetragen am Recht vorbei, denn mit ihnen ist A nicht befreundet.
  const fill = (person: string, slot: number, skip: number) => state.db.query("insert into public.group_members (group_id, person_id, slot, invited_by) select group_id, $2, $3::int, $1 from (select group_id from public.group_members where person_id = $1 and joined_at is not null order by group_id offset $4::int) g", [PERSON_A, person, slot, skip]);
  await fill(PERSON_C, 2, 0);
  await fill(PERSON_D, 3, 1);
  const [first, second] = (await state.db.query<{ group_id: string }>("select group_id from public.group_members where person_id = $1 order by group_id", [PERSON_A])).rows.map((row) => row.group_id);
  expect(await inviteFriend(first!, ids[PERSON_B]!)).toEqual({ said: "Die Einladung ist verschickt." }); // die 20.
  expect(await inviteFriend(second!, ids[PERSON_B]!)).toEqual({ error: "Mehr als 20 offene Einladungen gehen nicht. Ziehe eine zurück oder warte auf eine Antwort." });
  expect(logged).toEqual([]);
});
