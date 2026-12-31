import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Circle } from "../../freunde/daten";
import { createDatabase, queryAs } from "../support/supabase";

// Erfundene Personen und Gruppen. Die Datenbank ist echtes Postgres mit den Regeln aus den Migrationen.
// Hier geht es um die Regeln in einer Gruppe. Angriffe von außen stehen in zugriffsrechte.test.ts.
const account = (letter: string) => `00000000-0000-4000-8000-00000000000${letter}`;
const [A, B, C, D, E] = [account("a"), account("b"), account("c"), account("d"), account("e")];
const GROUP = "00000000-0000-4000-8000-0000000000aa";
const SECOND = "00000000-0000-4000-8000-0000000000ab";
const idOf = (who: string) => who.replace("4000", "4001");
const pictureOf = (who: string) => who.replace("4000", "4002");

let db: PGlite;

const call = async (who: string, sql: string, params: unknown[] = []) =>
  ((await queryAs(db, "authenticated", { sub: who, role: "authenticated", aal: "aal1" }, `select ${sql} as answer`, params)).rows[0] as { answer: unknown }).answer;
const create = (who: string, name: string | null = "Lauftreff", metrics: unknown = ["steps"], group = GROUP) => call(who, "public.create_group($1, $2, $3)", [group, name, metrics]);
const invite = (who: string, other: string, group = GROUP) => call(who, "public.invite_to_group($1, $2)", [group, idOf(other)]);
/** Zur Antwort gehören die Messwerte, die in der Einladung standen. Ohne Angabe sind es die richtigen. */
const answer = async (who: string, accept: boolean | null, group = GROUP, metrics?: unknown) =>
  call(who, "public.answer_invite($1, $2, $3)", [group, accept, metrics === undefined ? (await db.query<{ metrics: string[] }>("select metrics from public.groups where id = $1", [group])).rows[0]?.metrics : metrics]);
const leave = (who: string, group = GROUP) => call(who, "public.leave_group($1)", [group]);
const remove = (who: string, other: string, group = GROUP) => call(who, "public.remove_member($1, $2)", [group, idOf(other)]);
const rename = (who: string, name: string | null, group = GROUP) => call(who, "public.rename_group($1, $2)", [group, name]);
const circle = (who: string) => call(who, "public.my_circle()") as Promise<Circle>;

const befriend = (a: string, b: string, accepted = true) => db.query("insert into public.friendships (person_a, person_b, requested_by, accepted_at) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, case when $3 then now() end)", [a, b, accepted]);
/** Eingeladen und beigetreten. */
const join = async (who: string, by = A, group = GROUP) => expect([await invite(by, who, group), await answer(who, true, group)]).toEqual(["invited", true]);
/** Schreibt am Recht der Personen vorbei direkt in die Tabelle. */
const seat = (who: string, slot: number | null) => db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ($1, $2, $3, now())", [GROUP, who, slot]);
/** Wer auf welchem Platz sitzt. „?“ heißt eingeladen. */
const seats = async (group = GROUP) => (await db.query<{ seat: string }>("select m.slot || p.username || case when m.joined_at is null then '?' else '' end as seat from public.group_members m join public.profiles p using (person_id) where m.group_id = $1 order by m.slot", [group])).rows.map((row) => row.seat);
/** Wer leitet, aus der Sicht eines Mitglieds. */
const leader = async (who: string) => (await circle(who)).groups[0]!.members.filter(({ lead }) => lead).map(({ username }) => username);
const groups = async () => (await db.query("select id, name, metrics from public.groups order by id")).rows;
/** Lässt etwas Zeit vergehen, die Uhr der Testdatenbank kennt nur Millisekunden. */
const later = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeAll(async () => {
  db = await createDatabase();
});
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("truncate public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items");
  for (const who of [A, B, C, D, E]) await db.query("insert into public.profiles (person_id, id, username, picture, picture_content) values ($1, $2, $3, $4, $5)", [who, idOf(who), who.at(-1)!.repeat(3), pictureOf(who), `Bild von ${who.at(-1)}`]);
  // A kennt alle, die anderen kennen sich nicht.
  for (const who of [B, C, D, E]) await befriend(A, who);
});

describe("erstellen", () => {
  test("wer erstellt, ist sofort dabei und leitet, die Messwerte stehen in fester Reihenfolge", async () => {
    expect(await create(A, "Lauftreff", ["gym", "hrv_garmin", "steps"])).toBe("created");
    expect((await circle(A)).groups).toEqual([{
      id: GROUP, name: "Lauftreff", metrics: ["steps", "hrv_garmin", "gym"], lead: true,
      members: [{ id: idOf(A), username: "aaa", picture: pictureOf(A), since: expect.any(String), lead: true }], invited: [],
    }]);
  });

  test("doppelt gesendet entsteht nur eine Gruppe, und die zweite Sendung ändert nichts", async () => {
    expect([await create(A, "Lauftreff", ["steps", "weight"]), await create(A, "Anders", ["weight", "steps"])]).toEqual(["created", "created"]);
    expect(await groups()).toEqual([{ id: GROUP, name: "Lauftreff", metrics: ["steps", "weight"] }]);
    expect(await seats()).toEqual(["1aaa"]);
  });

  test("mit anderen Messwerten ist es kein doppeltes Senden: Sonst glaubte jemand nach einer verlorenen Antwort, das Gewicht sei nicht dabei", async () => {
    await create(A, "Lauftreff", ["steps", "weight"]);
    for (const other of [["steps"], ["weight"], ["steps", "weight", "gym"]]) await expect(create(A, "Lauftreff", other)).rejects.toMatchObject({ code: "23505", message: "Kennung vergeben", detail: undefined });
    expect(await groups()).toEqual([{ id: GROUP, name: "Lauftreff", metrics: ["steps", "weight"] }]);
    expect(await seats()).toEqual(["1aaa"]);
  });

  test("ohne Benutzernamen gibt es keine Gruppe", async () => {
    await call(A, "public.set_username(null)");
    expect(await create(A)).toBe("no_name");
    expect(await groups()).toEqual([]);
  });

  test("nach dem Erstellen lassen sich die Messwerte nicht mehr ändern", async () => {
    await create(A, "Lauftreff", ["steps", "gym"]);
    await rename(A, "Neu");
    await expect(create(A, "Neu", ["steps", "gym", "weight"])).rejects.toThrow("Kennung vergeben");
    expect(await groups()).toEqual([{ id: GROUP, name: "Neu", metrics: ["steps", "gym"] }]);
    // Außer dem Erstellen und dem Umbenennen fasst keine Funktion eine Gruppe an. Das Recht an der Tabelle fehlt allen, siehe zugriffsrechte.test.ts.
    const { rows } = await db.query("select proname as name from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ '(insert into|update) public\\.groups' order by proname");
    expect(rows).toEqual([{ name: "create_group" }, { name: "rename_group" }]);
  });

  test.each([
    ["ein Zeichen", "x"], ["40 Zeichen", "ü".repeat(40)], ["Leerzeichen und Satzzeichen in der Mitte", "Team „Früh & fit“ #1"],
    ["Emoji aus mehreren Zeichen", "\u{1F468}\u200D\u{1F469}\u200D\u{1F467} Familie"], ["nur so ein Emoji", "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}"], ["unsichtbares Zeichen im Wort", "Lauf\u00ADtreff"],
  ])("Name erlaubt: %s", async (_, name) => {
    expect(await create(A, name)).toBe("created");
    await rename(A, "Anders");
    expect(await rename(A, name)).toBe(true);
    expect((await circle(A)).groups).toMatchObject([{ name }]);
  });

  test.each([
    ["leer", ""], ["keiner", null], ["41 Zeichen", "x".repeat(41)], ["Leerzeichen vorn", " Lauftreff"], ["Leerzeichen hinten", "Lauftreff "], ["nur Leerzeichen", "   "],
    ["geschütztes Leerzeichen hinten", "Lauftreff\u00A0"], ["breites Leerzeichen vorn", "\u3000Lauftreff"], ["Zeilenumbruch", "Lauf\ntreff"], ["Zeilenumbruch am Ende", "Lauftreff\n"],
    ["Tabulator", "Lauf\ttreff"], ["Löschzeichen", "Lauf\u007Ftreff"], ["Zeilentrenner", "Lauf\u2028treff"], ["dreht die Schreibrichtung um", "Lauf\u202Etreff"],
    ["nur Leerraum ohne Breite", "\u200B"], ["nur Verbinder", "\u200D\u200D"], ["nur Wortverbinder", "\u2060"], ["nur weiches Trennzeichen", "\u00AD"], ["nur Füllzeichen", "\u3164"], ["nur Unsichtbares, gemischt", "\u200B \u3164\u00A0\u2060\u00AD\u200D"],
  ])("Name abgelehnt: %s", async (_, name) => {
    await expect(create(A, name)).rejects.toMatchObject({ code: "23514", message: "Gruppe abgelehnt", detail: undefined });
    await expect(db.query("insert into public.groups (id, name, metrics) values ($1, $2, '{steps}')", [GROUP, name])).rejects.toThrow(/violates (check|not-null) constraint/);
    await create(A);
    await expect(rename(A, name)).rejects.toMatchObject({ code: "23514", message: "Name abgelehnt", detail: undefined });
    expect(await groups()).toMatchObject([{ name: "Lauftreff" }]);
  });

  test("alle sieben Messwerte gehen zusammen", async () => {
    const all = ["steps", "sleep_minutes", "resting_hr", "hrv_sdnn", "hrv_garmin", "weight", "gym"];
    expect(await create(A, "Alles", all.toReversed())).toBe("created");
    expect((await circle(A)).groups[0]!.metrics).toEqual(all);
    await expect(db.query("insert into public.groups (id, name, metrics) values ($1, 'Verdreht', '{weight,steps}')", [SECOND])).rejects.toThrow("violates check constraint");
  });

  test.each([
    ["keine Liste", null], ["leere Liste", []], ["unbekannt", ["steps", "mood"]], ["andere Schreibweise", ["Steps"]], ["doppelt", ["steps", "steps"]], ["mit Lücke", ["steps", null]], ["nur Lücke", [null]],
  ])("Messwerte abgelehnt: %s", async (_, metrics) => {
    await expect(create(A, "Lauftreff", metrics)).rejects.toMatchObject({ code: "23514", message: "Gruppe abgelehnt", detail: undefined });
    await expect(db.query("insert into public.groups (id, name, metrics) values ($1, 'Lauftreff', $2)", [GROUP, metrics])).rejects.toThrow(/violates (check|not-null) constraint/);
    expect(await groups()).toEqual([]);
  });
});

describe("einladen", () => {
  beforeEach(() => create(A));

  test("jedes Mitglied lädt eigene Freunde ein, aber niemanden sonst", async () => {
    await join(B);
    expect(await invite(B, C)).toBe("not_friend");
    await befriend(B, C, false);
    await befriend(D, B, false);
    expect([await invite(B, C), await invite(B, D)]).toEqual(["not_friend", "not_friend"]); // Eine offene Anfrage reicht nicht, egal von wem.
    expect(await invite(A, account("f"))).toBe("gone");
    expect(await seats()).toEqual(["1aaa", "2bbb"]);
    await call(C, "public.answer_friend($1, true)", [idOf(B)]);
    expect(await invite(B, C)).toBe("invited");
    expect(await seats()).toEqual(["1aaa", "2bbb", "3ccc?"]);
  });

  test("bei vier Personen ist Schluss, offene Einladungen zählen mit, ein freier Platz wird wieder vergeben", async () => {
    for (const who of [B, C, D]) expect(await invite(A, who)).toBe("invited");
    expect(await invite(A, E)).toBe("full");
    for (const who of [B, C, D]) await answer(who, true);
    expect(await invite(A, E)).toBe("full");
    await leave(C);
    expect(await invite(A, E)).toBe("invited");
    expect(await seats()).toEqual(["1aaa", "2bbb", "3eee?", "4ddd"]);
  });

  test("auch direkt an der Tabelle gibt es keinen fünften Platz und niemanden doppelt", async () => {
    for (const [who, slot] of [[B, 2], [C, 3], [D, 4]] as const) await seat(who, slot);
    for (const slot of [1, 2, 3, 4]) await expect(seat(E, slot)).rejects.toThrow("duplicate key");
    for (const slot of [0, 5, -1, null]) await expect(seat(E, slot)).rejects.toThrow(/violates (check|not-null) constraint/);
    await leave(D);
    await expect(seat(B, 4)).rejects.toThrow("duplicate key");
  });

  test("doppelt eingeladen bleibt eine Einladung, und wer dabei ist, bleibt es, auch in einer vollen Gruppe", async () => {
    await join(B);
    for (const who of [C, D]) await invite(A, who);
    expect([await invite(A, C), await invite(A, B), await invite(A, A)]).toEqual(["invited", "member", "member"]);
    expect(await seats()).toEqual(["1aaa", "2bbb", "3ccc?", "4ddd?"]);
  });

  test("wer nur eingeladen ist, kann noch nichts: nicht einladen, umbenennen, entfernen oder austreten", async () => {
    await befriend(B, C);
    await invite(A, B);
    await invite(A, D);
    expect([await invite(B, C), await rename(B, "Neu"), await remove(B, D), await remove(B, A), await remove(B, E)]).toEqual(["gone", false, false, false, false]);
    await leave(B); // Das wäre eine Absage, und die gibt nur answer_invite.
    expect(await seats()).toEqual(["1aaa", "2bbb?", "3ddd?"]);
    expect(await groups()).toMatchObject([{ name: "Lauftreff" }]);
  });
});

describe("antworten", () => {
  beforeEach(async () => {
    await create(A);
    await invite(A, B);
  });

  test("doppelt angenommen bleibt angenommen, ein spätes Ablehnen beendet keine Mitgliedschaft", async () => {
    expect(await answer(B, true)).toBe(true);
    const { groups: before } = await circle(B);
    await later();
    expect([await answer(B, true), await answer(B, false)]).toEqual([true, false]);
    expect((await circle(B)).groups).toEqual(before); // Auch der Zeitpunkt bleibt, sonst kostete doppeltes Tippen womöglich die Leitung.
    expect(await seats()).toEqual(["1aaa", "2bbb"]);
  });

  test("doppelt abgelehnt ist kein Fehler, danach ist eine neue Einladung möglich", async () => {
    expect([await answer(B, false), await answer(B, false)]).toEqual([true, true]);
    expect(await seats()).toEqual(["1aaa"]);
    expect(await answer(B, true)).toBe(false);
    await join(B);
  });

  test("zugesagt ist nur, was in der Einladung stand, auch wenn die Gruppe inzwischen mit derselben Kennung neu entstanden ist", async () => {
    // A lockt mit Schritten, tritt aus und legt die Gruppe mit dem Gewicht neu an, während B die alte Einladung noch offen hat.
    await leave(A);
    await create(A, "Lauftreff", ["steps", "weight"]);
    await invite(A, B);
    for (const seen of [["steps"], ["weight", "steps"], ["steps", "weight", "gym"], [], [null], null]) expect(await answer(B, true, GROUP, seen)).toBe(false);
    expect(await seats()).toEqual(["1aaa", "2bbb?"]);
    expect(await answer(B, true, GROUP, ["steps", "weight"])).toBe(true);
    // Ablehnen geht immer.
    await invite(A, C);
    expect(await answer(C, false, GROUP, null)).toBe(true);
  });

  test("ohne Ja oder Nein ändert sich nichts", async () => {
    expect(await answer(B, null)).toBe(false);
    expect(await seats()).toEqual(["1aaa", "2bbb?"]);
    await answer(B, true);
    expect(await answer(B, null)).toBe(false);
    expect(await seats()).toEqual(["1aaa", "2bbb"]);
  });

  test("der Beitritt zählt ab der Zusage, nicht ab dem Beginn eines Aufrufs, der erst warten musste", async () => {
    const { rows } = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true), pg_sleep(0.01)", [JSON.stringify({ sub: B })]);
      await tx.query("select public.answer_invite($1, true, '{steps}')", [GROUP]);
      return tx.query("select joined_at > now() as later from public.group_members where person_id = $1", [B]);
    });
    expect(rows).toEqual([{ later: true }]);
  });

  test("eine zurückgezogene Einladung lässt sich nicht mehr annehmen", async () => {
    expect(await remove(A, B)).toBe(true);
    expect(await answer(B, true)).toBe(false);
    expect(await seats()).toEqual(["1aaa"]);
  });
});

describe("leiten", () => {
  beforeEach(async () => {
    await create(A);
    await join(B);
    await join(C);
  });

  test("tritt die Leitung aus, übernimmt, wer am längsten dabei ist, und wer zurückkommt, stellt sich hinten an", async () => {
    await leave(B);
    await later();
    await join(B);
    for (const who of [A, B, C]) expect(await leader(who)).toEqual(["aaa"]);
    await leave(A);
    for (const who of [B, C]) expect(await leader(who)).toEqual(["ccc"]); // B sitzt weiter vorn, ist aber neuer dabei.
    expect([await rename(B, "Von B"), await rename(C, "Von C")]).toEqual([false, true]);
    await later();
    await join(A, B);
    expect(await seats()).toEqual(["1aaa", "2bbb", "3ccc"]);
    expect(await leader(A)).toEqual(["ccc"]);
    expect((await circle(A)).groups).toMatchObject([{ name: "Von C", lead: false, members: [{ username: "ccc" }, { username: "bbb" }, { username: "aaa" }] }]);
  });

  test("nur die Leitung entfernt andere, sich selbst nimmt damit niemand heraus", async () => {
    expect([await remove(B, C), await remove(B, A), await remove(B, B), await remove(A, A)]).toEqual([false, false, false, false]);
    expect(await seats()).toEqual(["1aaa", "2bbb", "3ccc"]);
    expect([await remove(A, C), await remove(A, C)]).toEqual([true, true]); // Doppelt ist kein Fehler.
    expect(await seats()).toEqual(["1aaa", "2bbb"]);
    expect((await circle(C)).groups).toEqual([]);
  });

  test("offene Einladungen nimmt die Leitung zurück und wer sie verschickt hat, solange beides noch gilt", async () => {
    await befriend(B, D);
    await befriend(C, E);
    await invite(B, D);
    expect(await remove(C, D)).toBe(false);
    expect(await remove(B, D)).toBe(true);
    await invite(B, D);
    expect(await remove(A, D)).toBe(true);
    // Zugesagt: Jetzt entfernt nur noch die Leitung.
    await join(D, B);
    expect(await remove(B, D)).toBe(false);
    await leave(D);
    // Ausgetreten: Die eigene Einladung bleibt offen, zurückziehen kann man sie nicht mehr.
    await invite(C, E);
    await leave(C);
    expect(await remove(C, E)).toBe(false);
    expect(await seats()).toEqual(["1aaa", "2bbb", "4eee?"]);
  });

  test("umbenennen ändert nur den Namen dieser einen Gruppe", async () => {
    await create(A, "Zweite", ["weight"], SECOND);
    expect([await rename(A, "Neu"), await rename(B, "Von B")]).toEqual([true, false]);
    expect(await groups()).toEqual([{ id: GROUP, name: "Neu", metrics: ["steps"] }, { id: SECOND, name: "Zweite", metrics: ["weight"] }]);
  });
});

describe("Ende einer Gruppe", () => {
  beforeEach(async () => {
    await create(A);
    await join(B);
    await invite(A, C);
  });

  test("mit dem letzten Austritt verschwindet sie samt offener Einladungen, andere Gruppen bleiben", async () => {
    await create(A, "Zweite", ["steps"], SECOND);
    await leave(A);
    expect(await seats()).toEqual(["2bbb", "3ccc?"]);
    await leave(B);
    expect(await groups()).toMatchObject([{ id: SECOND }]);
    expect((await db.query("select group_id from public.group_members")).rows).toEqual([{ group_id: SECOND }]);
    expect(await answer(C, true)).toBe(false);
    expect(await answer(C, false)).toBe(true); // Die Einladung ist weg, also so wie gewünscht.
  });

  test("wer seine Daten löscht, ist überall draußen, die Gruppe geht ohne diese Person weiter", async () => {
    await call(A, "public.delete_my_data()");
    expect(await seats()).toEqual(["2bbb", "3ccc?"]);
    expect(await leader(B)).toEqual(["bbb"]);
    expect((await db.query("select invited_by from public.group_members order by slot")).rows).toEqual([{ invited_by: null }, { invited_by: null }]);
    expect((await circle(C)).invitations).toMatchObject([{ id: GROUP, by: null, members: [{ username: "bbb", lead: true }] }]);
    await call(C, "public.delete_my_data()");
    expect(await seats()).toEqual(["2bbb"]);
  });

  test("löscht die letzte Person ihre Daten, verschwindet die Gruppe samt offener Einladungen", async () => {
    await call(B, "public.delete_my_data()");
    await call(A, "public.delete_my_data()");
    expect(await groups()).toEqual([]);
    expect((await db.query("select * from public.group_members")).rows).toEqual([]);
  });

  test("wer einen Freund entfernt, bleibt mit ihm in der Gruppe, und offene Einladungen gelten weiter", async () => {
    for (const other of [B, C]) await call(A, "public.remove_friend($1)", [idOf(other)]);
    expect((await circle(A)).friends.map(({ username }) => username)).toEqual(["ddd", "eee"]);
    expect(await answer(C, true)).toBe(true);
    expect(await seats()).toEqual(["1aaa", "2bbb", "3ccc"]);
  });
});

describe("sehen", () => {
  beforeEach(async () => {
    await create(A, "Lauftreff", ["steps", "weight"]);
    await join(B);
    for (const who of [C, D]) await invite(A, who);
    // Ab hier zählt nur noch die Gruppe.
    await db.exec("truncate public.friendships");
  });

  test("Mitglieder sehen alle Personen und wer von ihnen eingeladen wurde", async () => {
    const { groups: [group], invitations } = await circle(B);
    const person = (who: string) => ({ id: idOf(who), username: who.at(-1)!.repeat(3), picture: pictureOf(who), since: expect.any(String) });
    expect(invitations).toEqual([]);
    expect(group).toEqual({
      id: GROUP, name: "Lauftreff", metrics: ["steps", "weight"], lead: false,
      members: [{ ...person(A), lead: true }, { ...person(B), lead: false }],
      invited: [{ ...person(C), mine: false }, { ...person(D), mine: false }],
    });
    expect((await circle(A)).groups[0]!.invited.map(({ mine }) => mine)).toEqual([true, true]);
  });

  test("eine Einladung zeigt die Messwerte, die Mitglieder und wer eingeladen hat, von weiteren Eingeladenen nur die Zahl", async () => {
    const seen = await circle(C);
    const person = (who: string) => ({ id: idOf(who), username: who.at(-1)!.repeat(3), picture: pictureOf(who), since: expect.any(String) });
    expect(seen.groups).toEqual([]);
    expect(seen.invitations).toEqual([{
      id: GROUP, name: "Lauftreff", metrics: ["steps", "weight"], since: expect.any(String), by: "aaa",
      members: [{ ...person(A), lead: true }, { ...person(B), lead: false }], open: 1,
    }]);
    for (const secret of ["ddd", idOf(D), pictureOf(D)]) expect(JSON.stringify(seen)).not.toContain(secret);
  });

  test("wer eingeladen hat, steht nur da, solange die Person noch dabei ist", async () => {
    await leave(A);
    expect((await circle(C)).invitations).toMatchObject([{ by: null, members: [{ username: "bbb", lead: true }], open: 1 }]);
    expect(JSON.stringify(await circle(C))).not.toContain("aaa");
    // Inzwischen selbst wieder eingeladen: Auch das erfahren andere Eingeladene nicht.
    await befriend(A, B);
    await invite(B, A);
    expect((await circle(C)).invitations).toMatchObject([{ by: null, open: 2 }]);
    expect(JSON.stringify(await circle(C))).not.toContain("aaa");
  });

  test("Gruppen und Einladungen stehen nach Namen, bei gleichem Namen nach Kennung", async () => {
    const more = ["00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2"] as const;
    await create(A, "Abendrunde", ["steps"], SECOND);
    await create(A, "Zirkel", ["steps"], more[1]);
    await create(A, "Zirkel", ["steps"], more[0]);
    await befriend(A, E);
    for (const id of [more[1], SECOND, more[0]]) await invite(A, E, id);
    expect((await circle(A)).groups.map(({ id }) => id)).toEqual([SECOND, GROUP, ...more]);
    expect((await circle(E)).invitations.map(({ id }) => id)).toEqual([SECOND, ...more]);
  });

  test("ein Bild sieht, wer mit der Person in einer Gruppe steht, wenn mindestens einer von beiden beigetreten ist", async () => {
    const pictures = async (who: string) => Promise.all([A, B, C, D, E].map(async (of) => ((await call(who, "public.picture_of($1)", [pictureOf(of)])) ? of.at(-1) : "-")));
    const seen = async () => Object.fromEntries(await Promise.all([A, B, C, D, E].map(async (who) => [who.at(-1), (await pictures(who)).join("")])));
    // C und D sind nur eingeladen und sehen sich nicht. E ist fremd.
    expect(await seen()).toEqual({ a: "abcd-", b: "abcd-", c: "abc--", d: "ab-d-", e: "----e" });
    await answer(C, true);
    expect(await seen()).toEqual({ a: "abcd-", b: "abcd-", c: "abcd-", d: "abcd-", e: "----e" });
    // Ausgetreten, entfernt oder abgesagt: ab sofort nichts mehr, in beide Richtungen.
    await leave(B);
    await remove(A, C);
    await answer(D, false);
    expect(await seen()).toEqual({ a: "a----", b: "-b---", c: "--c--", d: "---d-", e: "----e" });
  });

  test("die Kennung eines Kontos steht in keiner Antwort", async () => {
    for (const who of [A, B, C, D, E]) {
      const answers = JSON.stringify([await circle(who), await call(who, "public.export_my_data()")]);
      for (const secret of [A, B, C, D, E]) expect(answers).not.toContain(secret);
    }
  });
});

describe("Herunterladen", () => {
  test("nennt Gruppen und Einladungen mit allen Namen, aber ohne Bilder", async () => {
    await create(A, "Zweite", ["gym"], SECOND);
    await create(B, "Lauftreff", ["steps"]);
    await join(A, B);
    await befriend(B, C);
    await befriend(B, D);
    await invite(B, C);
    await invite(B, D);
    await invite(A, C, SECOND);
    const exported = async (who: string) => ((await call(who, "public.export_my_data()")) as { groups: object[] }).groups;
    const person = (who: string) => ({ id: idOf(who), username: who.at(-1)!.repeat(3), since: expect.any(String) });
    expect(await exported(A)).toEqual([
      { status: "member", id: GROUP, name: "Lauftreff", metrics: ["steps"], lead: false, members: [{ ...person(B), lead: true }, { ...person(A), lead: false }], invited: [{ ...person(C), mine: false }, { ...person(D), mine: false }] },
      { status: "member", id: SECOND, name: "Zweite", metrics: ["gym"], lead: true, members: [{ ...person(A), lead: true }], invited: [{ ...person(C), mine: true }] },
    ]);
    expect(await exported(D)).toEqual([
      { status: "invited", id: GROUP, name: "Lauftreff", metrics: ["steps"], since: expect.any(String), by: "bbb", members: [{ ...person(B), lead: true }, { ...person(A), lead: false }], open: 1 },
    ]);
    expect(await exported(E)).toEqual([]);
  });

  test("die Blöcke aus allen Dateien lassen sich wiederholen, und eine falsche Reihenfolge fällt auf", async () => {
    const read = (file: string) => readFileSync(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), "utf8");
    const last = (file: string) => read(file).slice(read(file).lastIndexOf("do $do$"));
    const blocks = ["20270110000000_trainings", "20270111000000_trainingsplaene", "20270112000000_eigene_uebungen_startseite", "20270113000000_freunde", "20270114000000_gruppen", "20270115000000_freigaben_entfallen", "20270116000000_zugang", "20270117000000_konto_loeschen", "20270123000000_rezeptfotos", "20270124000000_challenges", "20270125000000_teilen", "20270126000000_laufstrecken", "20270127000000_garmin", "20270128000000_puls"].map(last);
    const definitions = async () => (await db.query("select pg_get_functiondef(oid) as text from pg_proc where proname in ('export_my_data', 'delete_my_data') order by proname")).rows;
    const before = await definitions();
    await db.exec("begin");
    try {
      for (const block of [...blocks, ...blocks.toReversed()]) await db.exec(block);
      expect(await definitions()).toEqual(before);
      // Diese ältere Datei schreibt beide Funktionen ganz neu. Danach fehlen die Teile aus allen späteren, und die alten Freigaben sind wieder da.
      await db.exec(read("20270109000000_freigaben"));
      expect(await definitions()).not.toEqual(before);
      for (const block of blocks) await db.exec(block);
      expect(await definitions()).toEqual(before);
      await db.exec(read("20270109000000_freigaben"));
      await expect(db.exec(blocks[4]!)).rejects.toThrow("export_my_data: Stelle für groups fehlt");
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("Sperren", () => {
  /** Führt einen Aufruf aus und sagt, welche Zeilen er danach noch gesperrt hält. Die Testdatenbank hat nur eine Verbindung, echtes Warten lässt sich hier nicht nachstellen. */
  const locked = (who: string, sql: string, params: unknown[]) => db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who, role: "authenticated" })]);
    await tx.exec("set local role authenticated");
    await tx.query(`select ${sql}`, params);
    await tx.exec("reset role");
    // In xmax steht, wer eine Zeile zuletzt gesperrt hat, 0 heißt niemand.
    const { rows } = await tx.query<{ name: string }>("select name from public.groups where xmax <> 0 union all (select username from public.profiles where xmax <> 0 order by username)");
    return rows.map(({ name }) => name);
  });

  /** Was gesperrt ist, kurz bevor in einer Tabelle etwas gelöscht wird. Danach ist die Zeile weg, deshalb bricht hier ein Trigger ab und nennt die Namen. */
  const lockedBefore = (table: string, who: string, sql: string, params: unknown[] = []) => db.transaction(async (tx) => {
    await tx.exec(`create function public.look() returns trigger language plpgsql as $$ begin
        raise exception 'gesperrt: %', concat_ws(', ', (select string_agg(name, ', ' order by name) from public.groups where xmax <> 0), (select string_agg(username, ', ' order by username) from public.profiles where xmax <> 0));
      end $$;
      create trigger look before delete on public.${table} for each statement execute function public.look();`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who })]);
    await tx.query(`select ${sql}`, params);
  }).then(() => "nichts gelöscht", ({ message }: Error) => message);

  beforeEach(async () => {
    // B leitet, und A hat eingeladen, ist aber selbst nicht mehr dabei.
    await create(A);
    for (const who of [B, C, D]) await join(who);
    await leave(A);
    await db.exec("update public.groups set name = name; update public.profiles set username = username"); // neue Zeilen ohne alte Sperren
  });

  test.each([
    ["invite_to_group", E, "public.invite_to_group($1, $2)", [GROUP, idOf(B)], ["Lauftreff", "bbb", "eee"]],
    ["answer_invite, annehmen", E, "public.answer_invite($1, true, '{steps}')", [GROUP], ["Lauftreff"]],
    ["answer_invite, ablehnen", E, "public.answer_invite($1, false, '{steps}')", [GROUP], ["Lauftreff"]],
    ["leave_group", E, "public.leave_group($1)", [GROUP], ["Lauftreff"]],
    ["remove_member", E, "public.remove_member($1, $2)", [GROUP, idOf(B)], ["Lauftreff"]],
    ["rename_group", E, "public.rename_group($1, 'Neu')", [GROUP], ["Lauftreff"]],
    ["set_username(null)", A, "public.set_username(null)", [], ["Lauftreff"]],
  ])("%s sperrt die Gruppe auch dann, wenn die Person dort nichts darf", async (_, who, sql, params, expected) => {
    expect(await locked(who, sql, params)).toEqual(expected);
  });

  test("gibt es die Gruppe beim Sperren nicht, ist Schluss", async () => {
    // Entsteht sie gleich danach, liefe der Rest ohne Sperre. Zwei gleichzeitige Einladungen scheiterten dann aneinander, und die Meldung von Postgres nennt die Kennung des Kontos.
    // Dafür braucht es mehrere Verbindungen. Deshalb zählt hier, was im Quelltext direkt auf das Sperren folgt.
    const { rows } = await db.query(`select proname as name, prosrc ~ 'groups where id = [a-z_.]+ for update;\\s+if not found then return' as stops
      from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ 'groups where id = [^;]+ for update' order by proname`);
    expect(rows).toEqual(["answer_invite", "create_challenge", "delete_challenge", "drop_empty_group", "invite_to_group", "join_challenge", "leave_group", "remove_member", "rename_group", "share_item", "withdraw_shared_item"].map((name) => ({ name, stops: true })));
  });

  // Die Reihenfolge ist überall gleich: Profile, Gruppen, Mitglieder. Sonst warten zwei Aufrufe gegenseitig aufeinander.
  test("invite_to_group sperrt die Profile vor der Gruppe", async () => {
    // Ohne Gruppe ist beim Sperren Schluss, siehe oben. Was dann gesperrt ist, kam vorher.
    expect(await locked(E, "public.invite_to_group($1, $2)", [SECOND, idOf(B)])).toEqual(["bbb", "eee"]);
  });

  test("leave_group sperrt die Gruppe, bevor die Mitgliedschaft verschwindet", async () => {
    expect(await lockedBefore("group_members", B, "public.leave_group($1)", [GROUP])).toBe("gesperrt: Lauftreff");
  });

  test("set_username(null) sperrt erst das Profil und dann alle Gruppen nach ihrer Kennung", async () => {
    // Was zuerst gesperrt wird, ist mit einer Verbindung nicht zu sehen, nur im Quelltext.
    const { rows } = await db.query("select prosrc ~ 'profiles where person_id = [^;]+ for update;\\s+perform from public.groups where id in \\([^;]+\\) order by id for update;' as sorted from pg_proc where proname = 'set_username'");
    expect(rows).toEqual([{ sorted: true }]);
  });

  test("create_group sperrt das eigene Profil, damit es bis zum Eintragen da bleibt", async () => {
    // Doppelt gesendet trägt es nichts ein. Beim ersten Mal sperrt auch Postgres selbst, aber erst nach dem Eintragen.
    expect(await locked(B, "public.create_group($1, 'Lauftreff', '{steps}')", [GROUP])).toEqual(["bbb"]);
  });

  test("set_username(null) sperrt das eigene Profil schon vor dem Löschen, damit keine Gruppe mehr dazukommt", async () => {
    expect(await lockedBefore("profiles", A, "public.set_username(null)")).toBe("gesperrt: Lauftreff, aaa");
  });

  test("der Trigger sperrt die Gruppe auch selbst, wenn eine Mitgliedschaft ohne unsere Funktionen verschwindet", async () => {
    const { rows } = await db.transaction(async (tx) => {
      await tx.query("delete from public.group_members where person_id = $1", [C]);
      return tx.query("select name from public.groups where xmax <> 0");
    });
    expect(rows).toEqual([{ name: "Lauftreff" }]);
  });
});
