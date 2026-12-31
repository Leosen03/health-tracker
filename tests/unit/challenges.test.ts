import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { Challenge } from "../../challenges/challenge";
import { shiftDay } from "../../heute/rechnen";
import { createDatabase, queryAs } from "../support/supabase";

// Erfundene Personen und Werte. Die Datenbank ist echtes Postgres mit den Regeln aus den Migrationen.
const account = (letter: string) => `00000000-0000-4000-8000-00000000000${letter}`;
const [A, B, C, D] = [account("a"), account("b"), account("c"), account("d")];
const GROUP = "00000000-0000-4000-8000-0000000000aa";
const RACE = "00000000-0000-4000-8000-0000000000c1";
const TODAY = "2026-01-14";
const id = (index: number) => `00000000-0000-4000-8000-0000000000d${index}`;

let db: PGlite;
const call = async <T>(who: string | null, sql: string, params: unknown[] = []) =>
  ((await queryAs(db, "authenticated", who ? { sub: who, role: "authenticated", aal: "aal1" } : { role: "authenticated" }, `select ${sql} as answer`, params)).rows[0] as { answer: T }).answer;
const mine = (who: string | null) => call<Challenge[]>(who, "public.my_challenges()");
type Wish = { id?: string; group?: string; kind?: string; metric?: string; days?: number; goal?: number };
const create = (who: string | null, { id = RACE, group = GROUP, kind = "race", metric = "steps", days = 7, goal = 70_000 }: Wish = {}) =>
  call<string>(who, "public.create_challenge($1, $2, $3, $4, $5, $6)", [id, group, kind, metric, days, goal]);
const join = (who: string, wish = true, metric = "steps") => call<boolean>(who, "public.join_challenge($1, $2, $3)", [RACE, wish, metric]);
const remove = (who: string, challenge = RACE) => call<boolean>(who, "public.delete_challenge($1)", [challenge]);
const values = async (who: string) => (await mine(who))[0]!.people.map(({ username, value }) => [username, value]);
const store = (who: string, day: string, value: number | string, metric = "steps", source = "apple") =>
  db.query("insert into public.daily_metrics (person_id, day, metric, source, value, time_zone) values ($1, $2, $3, $4, $5, 'Europe/Berlin')", [who, day, metric, source, value]);
/** Als hätte sie schon vor so vielen Tagen begonnen. */
const startedAgo = (days: number, challenge = RACE) => db.query("update public.challenges set start_day = $1 where id = $2", [shiftDay(TODAY, -days), challenge]);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00Z`) });
  db = await createDatabase();
});
afterAll(async () => {
  await db.close();
  vi.useRealTimers();
});
beforeEach(async () => {
  await db.exec("truncate public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items, public.daily_metrics, public.workout_pulse, public.workout_routes, public.workouts");
  for (const who of [A, B, C, D]) await db.query("insert into public.profiles (person_id, id, username) values ($1, $2, $3)", [who, who.replace("4000", "4001"), who.at(-1)!.repeat(3)]);
  await db.query("insert into public.groups (id, name, metrics) values ($1, 'Lauftreff', '{steps,sleep_minutes,gym}')", [GROUP]);
  // A leitet, B ist dabei, C nur eingeladen, D steht draußen.
  for (const [index, who] of [A, B, C].entries()) await db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ($1, $2, $3, $4)", [GROUP, who, index + 1, who === C ? null : `2026-01-0${index + 1}T10:00:00Z`]);
});

describe("starten", () => {
  test("beginnt heute, und wer sie startet, macht mit", async () => {
    expect(await create(B)).toBe("created");
    expect(await mine(B)).toEqual([{
      id: RACE, group: GROUP, group_name: "Lauftreff", kind: "race", metric: "steps", start: TODAY, days: 7, goal: 70_000, joined: true, may_delete: true,
      people: [{ id: B.replace("4000", "4001"), username: "bbb", picture: null, me: true, value: null }],
    }]);
  });

  test("doppeltes Senden legt nur eine an, dieselbe Kennung mit anderen Angaben geht nicht", async () => {
    await create(A);
    expect(await create(A)).toBe("created");
    expect(await mine(A)).toHaveLength(1);
    await expect(create(A, { goal: 5 })).rejects.toThrow("Kennung vergeben");
    await expect(create(B)).rejects.toThrow("Kennung vergeben");
  });

  test.each([["Eingeladene", C], ["Fremde", D], ["niemand", null]])("%s können es nicht", async (_, who) => {
    expect(await create(who)).toBe("gone");
    expect((await db.query("select from public.challenges")).rows).toEqual([]);
  });

  test("höchstens drei laufen gleichzeitig, beendete zählen nicht", async () => {
    for (const index of [1, 2, 3]) expect(await create(A, { id: id(index) })).toBe("created");
    expect(await create(B, { id: id(4) })).toBe("full");
    await startedAgo(6, id(1)); // Heute ist der letzte Tag.
    expect(await create(B, { id: id(4) })).toBe("full");
    await startedAgo(7, id(1));
    expect(await create(B, { id: id(4) })).toBe("created");
  });

  test.each<[string, Wish]>([
    ["Rangliste für Schlaf", { metric: "sleep_minutes" }], ["Gewicht", { metric: "weight", kind: "together" }], ["Ruhepuls", { metric: "resting_hr" }],
    ["andere Dauer", { days: 8 }], ["kein Ziel", { goal: 0 }], ["andere Art", { kind: "solo" }],
  ])("abgelehnt: %s", async (_, wish) => {
    await expect(create(A, wish)).rejects.toThrow("Challenge abgelehnt");
  });

  test("nur mit Messwerten, die die Gruppe teilt", async () => {
    await db.query("update public.groups set metrics = '{gym}'");
    await expect(create(A)).rejects.toThrow("Challenge abgelehnt");
    expect(await create(A, { metric: "gym", goal: 3 })).toBe("created");
    expect(await create(A, { id: id(1), metric: "gym", kind: "together", goal: 9 })).toBe("created");
  });
});

describe("wer was sieht", () => {
  test("Summen erst, wenn man selbst mitmacht, und nach dem Aussteigen nicht mehr", async () => {
    await create(A);
    await store(A, TODAY, 8_000);
    await store(B, TODAY, 6_000);
    expect(await mine(B)).toMatchObject([{ joined: false, may_delete: false }]);
    expect((await mine(B))[0]!.people).toEqual([{ id: A.replace("4000", "4001"), username: "aaa", picture: null, me: false }]);
    expect(await values(A)).toEqual([["aaa", 8_000]]); // Von B sieht A noch nichts.
    expect(await join(B)).toBe(true);
    expect(await join(B)).toBe(true);
    expect(await values(B)).toEqual([["aaa", 8_000], ["bbb", 6_000]]);
    expect(await join(B, false)).toBe(true);
    expect(await values(A)).toEqual([["aaa", 8_000]]);
    expect((await mine(B))[0]!.people[0]).not.toHaveProperty("value");
  });

  test.each([["Eingeladene", C], ["Fremde", D]])("%s sehen und ändern nichts", async (_, who) => {
    await create(A);
    expect(await mine(who)).toEqual([]);
    expect(await join(who)).toBe(false);
    expect(await join(who, false)).toBe(false);
    expect(await remove(who)).toBe(false);
    expect((await mine(A))[0]!.people).toHaveLength(1);
  });

  test("keine Antwort nennt die Kennung eines Kontos", async () => {
    await create(A);
    await join(B);
    for (const who of [A, B]) for (const account of [A, B]) expect(JSON.stringify(await mine(who))).not.toContain(account);
  });

  test("mit dem Austritt aus der Gruppe endet die Teilnahme, die Challenge bleibt", async () => {
    await create(A);
    await join(B);
    await call(A, "public.leave_group($1)", [GROUP]);
    expect(await mine(A)).toEqual([]);
    expect((await mine(B))[0]!.people.map(({ username }) => username)).toEqual(["bbb"]);
    await call(B, "public.leave_group($1)", [GROUP]);
    expect((await db.query("select from public.challenges")).rows).toEqual([]);
  });

  test("mit dem Profil verschwindet die Teilnahme", async () => {
    await create(B);
    await join(A);
    await call(B, "public.set_username(null)");
    expect(await mine(A)).toMatchObject([{ people: [{ username: "aaa" }] }]);
  });
});

describe("zählen", () => {
  test("vom Starttag bis zum Ende, eine Quelle je Tag, gerundet", async () => {
    await create(A);
    await startedAgo(8);
    for (const ago of [9, 8, 2, 1]) await store(A, shiftDay(TODAY, -ago), 1_040); // Davor und danach zählt nicht.
    await store(A, shiftDay(TODAY, -8), 90_000, "steps", "garmin");
    expect(await values(A)).toEqual([["aaa", 2_100]]);
  });

  test("künftige Tage zählen nicht", async () => {
    await create(A);
    await store(A, shiftDay(TODAY, 1), 5_000);
    expect(await values(A)).toEqual([["aaa", null]]);
  });

  test("Schlaf zusammen, in Minuten", async () => {
    await create(A, { kind: "together", metric: "sleep_minutes", goal: 6_000 });
    await store(A, TODAY, 433, "sleep_minutes");
    expect(await values(A)).toEqual([["aaa", 435]]);
  });

  test("Gym zählt Tage, zwei Trainings am selben Tag nur einmal", async () => {
    await create(A, { metric: "gym", goal: 3 });
    await startedAgo(2);
    const train = (at: string, program: string, sets: unknown[]) => db.query("insert into public.workouts (id, person_id, started_at, time_zone, seconds, name, program, goal, sets) values (gen_random_uuid(), $1, $2, 'Europe/Berlin', 3600, 'Training', $3, 'build', $4)", [A, at, program, JSON.stringify(sets)]);
    const loaded = [{ exercise: "beinpresse", set: 1, reps: 8, weight: 100 }];
    await train("2026-01-12T08:00:00Z", "gym", loaded);
    await train("2026-01-12T18:00:00Z", "gym", loaded);
    await train("2026-01-13T23:30:00Z", "gym", loaded); // In Berlin schon der 14.
    await train("2026-01-11T12:00:00Z", "gym", loaded);
    await train("2026-01-13T12:00:00Z", "home", [{ exercise: "liegestuetze", set: 1, reps: 8 }]);
    expect(await values(A)).toEqual([["aaa", 2]]);
  });

  test("unsinnige Werte lösen keinen Fehler aus", async () => {
    await create(A);
    await join(B);
    await store(B, TODAY, "Infinity");
    expect(await values(A)).toEqual([["aaa", null], ["bbb", 200_000]]);
  });
});

test("einsteigen geht nur, solange sie läuft, aussteigen auch danach", async () => {
  await create(A);
  await startedAgo(6);
  expect(await join(B)).toBe(true);
  await startedAgo(7);
  expect(await join(B, false)).toBe(true);
  expect(await join(B)).toBe(false);
});

test("eine Zusage gilt nur für den Messwert, der dabei auf dem Bildschirm stand", async () => {
  await create(A);
  // Während B die Seite offen hat, wird daraus unter derselben Kennung eine andere.
  await remove(A);
  await create(A, { kind: "together", metric: "sleep_minutes", goal: 6_000 });
  await store(B, TODAY, 310, "sleep_minutes");
  expect(await join(B)).toBe(false);
  expect(await values(A)).toEqual([["aaa", null]]);
  expect(await join(B, true, "sleep_minutes")).toBe(true);
});

test("löschen können nur die Leitung und wer sie gestartet hat", async () => {
  await create(A);
  await join(B);
  expect(await remove(B)).toBe(false);
  expect(await remove(A)).toBe(true);
  expect(await remove(A)).toBe(false);
  await create(B);
  expect(await mine(A)).toMatchObject([{ may_delete: true }]);
  expect(await remove(A)).toBe(true);
  await create(B);
  expect(await remove(B)).toBe(true);
});

test("Herunterladen enthält nur die eigene Summe", async () => {
  await create(A);
  await join(B);
  await store(A, TODAY, 8_000);
  await store(B, TODAY, 6_000);
  const { challenges } = await call<{ challenges: Record<string, unknown>[] }>(B, "public.export_my_data()");
  expect(challenges).toMatchObject([{ id: RACE, group_name: "Lauftreff", value: 6_000 }]);
  expect(JSON.stringify(challenges)).not.toMatch(/"value":8000|people|aaa/);
});
