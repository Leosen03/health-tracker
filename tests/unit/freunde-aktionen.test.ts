import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { GET as exportData } from "../../app/konto/export/route";
import { GET as getPicture } from "../../app/konto/profil/bild/[id]/route";
import { answerFriend, askFriend, removeFriend, removePicture, savePicture, saveUsername, searchPeople, withdrawRequest } from "../../freunde/aktionen";
import { getCircle } from "../../freunde/daten";
import { addAccounts, createDatabase, restAs } from "../support/supabase";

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

/** Kein echtes Foto: Der Server prüft nur Größe und Dateianfang. */
const jpeg = (size: number, start = [0xff, 0xd8, 0xff]) => new Uint8Array(size).fill(0x4c).map((byte, index) => start[index] ?? byte);
const upload = (bytes: Uint8Array<ArrayBuffer>) => {
  const form = new FormData();
  form.set("picture", new Blob([bytes], { type: "image/jpeg" }), "lea.jpg");
  return savePicture(form);
};
const stored = async () => (await state.db.query("select username, picture, picture_content from public.profiles order by username")).rows as { username: string; picture: string | null; picture_content: string | null }[];
const fetchPicture = (id: string) => getPicture(new Request("http://localhost/"), { params: Promise.resolve({ id }) });

beforeAll(async () => {
  vi.stubEnv("FOTO_SCHLUESSEL", Buffer.alloc(32, "test").toString("base64"));
  state.db = await createDatabase();
});
afterAll(() => {
  vi.unstubAllEnvs();
  return state.db.close();
});
beforeEach(async () => {
  await state.db.exec("truncate public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items");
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
  expect(await getCircle()).toEqual({ profile: null, friends: [], incoming: [], outgoing: [], groups: [], invitations: [] });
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

test("ein Bild liegt verschlüsselt in der Datenbank, man selbst bekommt es zurück", async () => {
  await saveUsername("lea_1");
  const photo = jpeg(100_000);
  expect(await upload(photo)).toEqual({ done: true });
  const [row] = await stored();
  const bytes = Buffer.from(row!.picture_content!, "base64");
  expect(bytes.includes(Buffer.from(photo.slice(0, 16)))).toBe(false);
  expect(bytes.includes(Buffer.alloc(16, 0x4c))).toBe(false);
  expect((await getCircle()).profile).toMatchObject({ username: "lea_1", picture: row!.picture });

  const answer = await fetchPicture(row!.picture!);
  expect(answer.status).toBe(200);
  expect(new Uint8Array(await answer.arrayBuffer())).toEqual(photo);
  expect(Object.fromEntries(answer.headers)).toMatchObject({ "content-type": "image/jpeg", "cache-control": "private, no-store" });
});

test("Fremde bekommen das Bild nicht, auch nicht mit der Kennung", async () => {
  await saveUsername("lea_1");
  await upload(jpeg(500));
  const { picture, picture_content } = (await stored())[0]!;
  state.person = PERSON_B;
  expect((await fetchPicture(picture!)).status).toBe(404);
  // Auch der verschlüsselte Text nützt nichts, wenn ihn jemand unter einer eigenen Kennung ablegt.
  await saveUsername("jona");
  const OWN = "00000000-0000-4000-8000-0000000000ff";
  await state.db.query("update public.profiles set picture = $1, picture_content = $2 where person_id = $3", [OWN, picture_content, PERSON_B]);
  expect((await fetchPicture(OWN)).status).toBe(404);
});

test("ein neues Bild bekommt eine neue Kennung, die alte gilt nicht mehr", async () => {
  await saveUsername("lea_1");
  await upload(jpeg(500));
  const first = (await stored())[0]!.picture!;
  await upload(jpeg(600));
  const second = (await stored())[0]!.picture!;
  expect(second).not.toBe(first);
  expect((await fetchPicture(first)).status).toBe(404);
  expect((await fetchPicture(second)).status).toBe(200);
  expect(await removePicture()).toEqual({ done: true });
  expect(await stored()).toEqual([{ username: "lea_1", picture: null, picture_content: null }]);
  expect((await fetchPicture(second)).status).toBe(404);
});

test.each([
  ["zu groß", () => upload(jpeg(100_001))],
  ["PNG", () => upload(jpeg(500, [0x89, 0x50, 0x4e]))],
  ["nur das erste Zeichen stimmt", () => upload(jpeg(500, [0xff, 0xfe, 0xff]))],
  ["nur die ersten beiden Zeichen stimmen", () => upload(jpeg(500, [0xff, 0xd8, 0x00]))],
  ["HTML mit falschem Namen", () => upload(new TextEncoder().encode("<script>alert(1)</script>"))],
  ["leer", () => upload(new Uint8Array())],
  ["Text statt Datei", () => {
    const form = new FormData();
    form.set("picture", "lea");
    return savePicture(form);
  }],
  ["gar nichts", () => savePicture(new FormData())],
  ["kein Formular", () => savePicture(null as unknown as FormData)],
])("Bild wird abgelehnt: %s", async (_, attempt) => {
  await saveUsername("lea_1");
  expect(await attempt()).toEqual({ error: "Dieses Bild lässt sich nicht verwenden. Nimm ein anderes." });
  expect(await stored()).toEqual([{ username: "lea_1", picture: null, picture_content: null }]);
});

test("ohne Anmeldung führt der Weg auch beim Bild zur Anmeldung", async () => {
  state.person = "";
  await expect(upload(jpeg(500))).rejects.toThrow("NEXT_REDIRECT");
  await expect(removePicture()).rejects.toThrow("NEXT_REDIRECT");
});

test.each([["fehlt", ""], ["ist ein anderer", Buffer.alloc(32, "anders").toString("base64")]])("der Schlüssel %s: Seite und Download gehen weiter, das Bild bleibt verschlüsselt", async (_, other) => {
  await saveUsername("lea_1");
  await upload(jpeg(500));
  const { picture, picture_content } = (await stored())[0]!;
  const key = process.env.FOTO_SCHLUESSEL!;
  vi.stubEnv("FOTO_SCHLUESSEL", other);
  try {
    expect((await fetchPicture(picture!)).status).toBe(404);
    expect(JSON.parse(await (await exportData()).text()).daten.profiles).toMatchObject([{ username: "lea_1", picture_content, encrypted: true }]);
    if (!other) {
      expect(await upload(jpeg(600))).toEqual({ error: "Bilder sind noch nicht eingerichtet. Dein Profil funktioniert auch ohne." });
      expect(await stored()).toMatchObject([{ picture, picture_content }]);
      expect(JSON.stringify(logged)).toContain("FOTO_SCHLUESSEL");
    }
  } finally {
    vi.stubEnv("FOTO_SCHLUESSEL", key);
  }
});

test("ohne Benutzernamen gibt es kein Bild", async () => {
  expect(await upload(jpeg(500))).toEqual({ error: "Wähle zuerst einen Benutzernamen." });
  expect(await stored()).toEqual([]);
});

test("eine Störung beim Bild wird erklärt und verrät nichts", async () => {
  await saveUsername("lea_1");
  await upload(jpeg(500));
  const { picture } = (await stored())[0]!;
  state.broken = true;
  expect(await upload(jpeg(500))).toEqual({ error: FAILED });
  expect(await removePicture()).toEqual({ error: FAILED });
  expect((await fetchPicture(picture!)).status).toBe(503);
  state.broken = false;
  expect((await fetchPicture("keine-kennung")).status).toBe(404);
});

test("der Download enthält das eigene Bild lesbar", async () => {
  await saveUsername("lea_1");
  const photo = jpeg(500);
  await upload(photo);
  const { id, picture, ...rest } = JSON.parse(await (await exportData()).text()).daten.profiles[0];
  expect(rest).toEqual({ username: "lea_1", created_at: expect.any(String), picture_content: Buffer.from(photo).toString("base64") });
  expect([id, picture]).toEqual([expect.any(String), (await stored())[0]!.picture]);
  await removePicture();
  expect(JSON.parse(await (await exportData()).text()).daten.profiles).toMatchObject([{ username: "lea_1", picture: null, picture_content: null }]);
});

/** Zwei Personen mit Namen. Zurück kommen ihre öffentlichen Kennungen, angemeldet ist danach A. */
async function people() {
  state.person = PERSON_B;
  await saveUsername("jona");
  const jona = (await getCircle()).profile!.id;
  state.person = PERSON_A;
  await saveUsername("lea_1");
  return { lea: (await getCircle()).profile!.id, jona };
}

test("suchen: Großbuchstaben und Leerzeichen stören nicht, zu kurz oder ungültig fragt niemanden", async () => {
  const { jona } = await people();
  expect(await searchPeople(" JON")).toEqual({ people: [{ id: jona, username: "jona" }] });
  expect(await searchPeople("lea")).toEqual({ people: [] });
  addresses.length = 0;
  for (const text of ["jo", "", "jona m", "%%%", null as unknown as string]) expect(await searchPeople(text)).toEqual({ people: [] });
  expect(addresses).toEqual([]);
});

test("fragen und annehmen, danach ist das Bild des anderen zu sehen", async () => {
  const { lea, jona } = await people();
  await upload(jpeg(500));
  const { picture } = (await getCircle()).profile!;
  expect(await askFriend(jona)).toEqual({ said: "Deine Anfrage ist gesendet." });
  state.person = PERSON_B;
  expect((await getCircle()).incoming).toMatchObject([{ id: lea, username: "lea_1", picture }]);
  expect((await fetchPicture(picture!)).status).toBe(200);
  expect(await answerFriend(lea, true)).toEqual({ said: "Ihr seid jetzt Freunde." });
  expect((await fetchPicture(picture!)).status).toBe(200);
  expect(await removeFriend(lea)).toEqual({ said: "Ihr seid keine Freunde mehr." });
  expect((await fetchPicture(picture!)).status).toBe(404);
});

test("wer zurückfragt, nimmt an", async () => {
  const { lea, jona } = await people();
  await askFriend(jona);
  state.person = PERSON_B;
  expect(await askFriend(lea)).toEqual({ said: "Ihr seid jetzt Freunde." });
});

test("was sich inzwischen geändert hat, wird erklärt", async () => {
  const { lea, jona } = await people();
  await askFriend(jona);
  expect(await withdrawRequest(jona)).toEqual({ said: "Deine Anfrage ist zurückgezogen." });
  state.person = PERSON_B;
  expect(await answerFriend(lea, true)).toEqual({ error: "Diese Anfrage gibt es nicht mehr. Unten steht der aktuelle Stand." });
  expect(await answerFriend(lea, false)).toEqual({ said: "Die Anfrage ist abgelehnt." });
  state.person = PERSON_A;
  await askFriend(jona);
  state.person = PERSON_B;
  await answerFriend(lea, true);
  expect(await answerFriend(lea, false)).toEqual({ error: "Diese Anfrage gibt es nicht mehr. Unten steht der aktuelle Stand." });
  await state.db.query("delete from public.profiles where person_id = $1", [PERSON_A]);
  expect(await askFriend(lea)).toEqual({ error: "Diese Person gibt es hier nicht mehr." });
  await state.db.query("delete from public.profiles where person_id = $1", [PERSON_B]);
  expect(await askFriend(lea)).toEqual({ error: "Wähle zuerst einen Benutzernamen." });
});

test("höchstens 20 offene Anfragen", async () => {
  await people();
  await addAccounts(state.db, Array.from({ length: 21 }, (_, n) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`));
  await state.db.query("insert into public.profiles (person_id, id, username) select ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, ('00000000-0000-4001-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'viele_' || n from generate_series(0, 20) n");
  const idOf = (n: number) => `00000000-0000-4001-8000-0000000001${String(n).padStart(2, "0")}`;
  for (let n = 0; n < 20; n++) await askFriend(idOf(n));
  expect(await askFriend(idOf(20))).toEqual({ error: "Du hast schon 20 offene Anfragen. Zieh zuerst eine zurück." });
});

test("Unsinn aus dem Browser erreicht die Datenbank nicht", async () => {
  await people();
  addresses.length = 0;
  for (const wrong of ["", "lea", null, { id: 1 }] as string[]) {
    expect(await askFriend(wrong)).toEqual({ error: FAILED });
    expect(await answerFriend(wrong, true)).toEqual({ error: FAILED });
    expect(await removeFriend(wrong)).toEqual({ error: FAILED });
  }
  expect(await answerFriend(PERSON_B, "ja" as unknown as boolean)).toEqual({ error: FAILED });
  expect(addresses).toEqual([]);
});

test("Störung bei Freunden: überall eine Meldung", async () => {
  const { jona } = await people();
  state.broken = true;
  expect(await searchPeople("jona")).toEqual({ error: "Die Suche antwortet gerade nicht. Versuch es gleich noch einmal." });
  for (const attempt of [askFriend(jona), answerFriend(jona, true), removeFriend(jona)]) expect(await attempt).toEqual({ error: FAILED });
});
