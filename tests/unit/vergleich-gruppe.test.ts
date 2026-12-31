import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { MemberValues } from "../../freigaben/gruppenvergleich";
import { type GroupMetric, allMetrics } from "../../freigaben/messwerte";
import { shiftDay } from "../../heute/rechnen";
import { type StoredValue, choose } from "../../heute/werte";
import { createDatabase, queryAs } from "../support/supabase";

// Erfundene Personen und Werte. Die Datenbank ist echtes Postgres mit den Regeln aus den Migrationen.
// Hier geht es darum, was eine Gruppe voneinander sieht und wer davon nichts sieht.
const account = (letter: string) => `00000000-0000-4000-8000-00000000000${letter}`;
const [A, B, C, D, E] = [account("a"), account("b"), account("c"), account("d"), account("e")];
const GROUP = "00000000-0000-4000-8000-0000000000aa";
const SECOND = "00000000-0000-4000-8000-0000000000ab";
const idOf = (who: string) => who.replace("4000", "4001");

/** Mittwoch. Die Woche begann am 12. Januar, die vier vollen davor am 15. Dezember, die 30 Tage am 16. Dezember. */
const TODAY = "2026-01-14";
const YESTERDAY = shiftDay(TODAY, -1);
const TOMORROW = shiftDay(TODAY, 1);

let db: PGlite;

const call = async (who: string | null, sql: string, params: unknown[] = []) =>
  ((await queryAs(db, "authenticated", who ? { sub: who, role: "authenticated", aal: "aal1" } : { role: "authenticated" }, `select ${sql} as answer`, params)).rows[0] as { answer: unknown }).answer;
const compare = (who: string | null, group: string | null = GROUP) => call(who, "public.compare_group($1)", [group]) as Promise<MemberValues[] | null>;
/** Wen jemand im Vergleich sieht. */
const seenBy = async (who: string) => (await compare(who))?.map(({ id }) => id);
/** Was die Gruppe von A zu einem Messwert sieht. */
const shown = async <M extends GroupMetric>(metric: M) => (await compare(A))!.find(({ id }) => id === idOf(A))![metric];

const befriend = (a: string, b: string) => db.query("insert into public.friendships (person_a, person_b, requested_by, accepted_at) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, now())", [a, b]);
/** Legt eine Gruppe direkt an. Beigetreten sind alle, in dieser Reihenfolge. */
const found = async (metrics: GroupMetric[], members = [A, B], group = GROUP) => {
  await db.query("insert into public.groups (id, name, metrics) values ($1, 'Lauftreff', $2)", [group, metrics]);
  for (const [index, who] of members.entries()) await db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ($1, $2, $3, now())", [group, who, index + 1]);
};

const store = (who: string, rows: StoredValue[]) =>
  db.query("insert into public.daily_metrics (person_id, day, metric, source, value, time_zone) select $1, day, metric, source, value, 'Europe/Berlin' from jsonb_to_recordset($2::jsonb) r (day date, metric text, source text, value float8)", [who, JSON.stringify(rows)]);
/** Ein Wert je Tag, der letzte steht am Tag `last`. */
const inARow = (metric: string, values: number[], last = TODAY, source = "apple"): StoredValue[] => values.map((value, index) => ({ day: shiftDay(last, index + 1 - values.length), metric, source, value }));
/** Sieben Tage, so viele braucht ein Schnitt mindestens. Im Schnitt ergeben sie den mittleren Wert. */
const week = (middle: number, step: number) => [-1, -1, -1, 0, 1, 1, 1].map((side) => middle + side * step);
const weigh = (who: string, day: string, weight: number, note = "", details: object = {}) =>
  db.query("insert into public.weight_entries (person_id, day, weight, note, details) values ($1, $2, $3, $4, $5)", [who, day, weight, note, JSON.stringify(details)]);
const LOADED = [{ exercise: "beinpresse", set: 1, reps: 8, weight: 100 }];
const train = (who: string, startedAt: string, { program = "gym", zone = "Europe/Berlin", sets = LOADED as unknown[], name = "Oberkörper A" } = {}) =>
  db.query("insert into public.workouts (id, person_id, started_at, time_zone, seconds, name, program, goal, sets) values (gen_random_uuid(), $1, $2, $3, 3600, $4, $5, 'build', $6)", [who, startedAt, zone, name, program, JSON.stringify(sets)]);
/** Zu jedem Messwert ist etwas da. */
const fill = async (who: string) => {
  await store(who, [...inARow("steps", week(8000, 1000)), ...inARow("sleep_minutes", week(410, 10)), ...inARow("resting_hr", week(56, 1)), ...inARow("hrv_sdnn", week(41, 1)), ...inARow("hrv_garmin", week(61, 1), TODAY, "garmin")]);
  await weigh(who, TODAY, 80.4);
  await train(who, `${TODAY}T08:00:00Z`);
};

beforeAll(async () => {
  // Die Testdatenbank richtet sich nach dieser Uhr. Sie steht schon vor dem Anlegen und geht in dieser Datei nie zurück, sonst stolpern die Zeitgeber von Postgres.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00Z`) });
  db = await createDatabase();
});
afterAll(async () => {
  await db.close();
  vi.useRealTimers();
});
beforeEach(async () => {
  await db.exec("truncate public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items, public.daily_metrics, public.weight_entries, public.workout_pulse, public.workout_routes, public.workouts");
  for (const who of [A, B, C, D, E]) await db.query("insert into public.profiles (person_id, id, username) values ($1, $2, $3)", [who, idOf(who), who.at(-1)!.repeat(3)]);
});

test("die Datenbank richtet sich nach der gestellten Uhr, sonst prüften die Tests hier nichts", async () => {
  expect((await db.query("select now() as now")).rows).toEqual([{ now: new Date(`${TODAY}T12:00:00Z`) }]);
});

describe("wer etwas sieht", () => {
  const create = (who: string) => call(who, "public.create_group($1, 'Lauftreff', '{steps,weight}')", [GROUP]);
  const invite = (who: string, other: string) => call(who, "public.invite_to_group($1, $2)", [GROUP, idOf(other)]);
  const answer = (who: string, accept: boolean) => call(who, "public.answer_invite($1, $2, '{steps,weight}')", [GROUP, accept]);

  beforeEach(async () => {
    // A hat erstellt, B ist beigetreten, C nur eingeladen. D ist mit beiden befreundet, E kennt niemanden. Werte haben alle.
    for (const who of [A, B, C, D, E]) await fill(who);
    for (const [one, other] of [[A, B], [A, C], [A, D], [B, D]] as const) await befriend(one, other);
    expect([await create(A), await invite(A, B), await answer(B, true), await invite(A, C)]).toEqual(["created", "invited", true, "invited"]);
  });

  test("wer beigetreten ist, sieht sich und die anderen Beigetretenen, von Eingeladenen steht nichts da", async () => {
    for (const who of [A, B]) expect(await seenBy(who)).toEqual([idOf(A), idOf(B)]);
  });

  test.each([["Fremde", E], ["Befreundete ohne Gruppe", D], ["Eingeladene", C], ["ohne Anmeldung", null]])("%s: nichts", async (_, who) => {
    expect(await compare(who)).toBeNull();
  });

  test("ob es eine Gruppe gibt, ist an der Antwort nicht zu erkennen", async () => {
    for (const who of [A, E, null]) for (const group of [SECOND, null]) expect(await compare(who, group)).toBeNull();
  });

  test("mit dem Beitritt sieht man die Gruppe und sie einen selbst, abgelehnt bleibt es bei nichts", async () => {
    await answer(C, false);
    expect(await compare(C)).toBeNull();
    await invite(A, C);
    await answer(C, true);
    for (const who of [A, B, C]) expect(await seenBy(who)).toEqual([idOf(A), idOf(B), idOf(C)]);
  });

  test.each([
    ["Austritt", () => call(B, "public.leave_group($1)", [GROUP])],
    ["Entfernen", () => call(A, "public.remove_member($1, $2)", [GROUP, idOf(B)])],
    ["Löschen des Profils", () => call(B, "public.set_username(null)")],
  ])("%s wirkt sofort in beide Richtungen", async (_, end) => {
    await end();
    expect(await compare(B)).toBeNull();
    expect(await seenBy(A)).toEqual([idOf(A)]);
  });

  test("wer nach dem Austritt wieder eingeladen ist, sieht bis zur Zusage nichts und wird nicht gesehen", async () => {
    await call(B, "public.leave_group($1)", [GROUP]);
    await invite(A, B);
    expect(await compare(B)).toBeNull();
    expect(await seenBy(A)).toEqual([idOf(A)]);
  });

  test("ohne Freundschaft bleibt die gemeinsame Gruppe, wie sie ist", async () => {
    await call(A, "public.remove_friend($1)", [idOf(B)]);
    for (const who of [A, B]) expect(await seenBy(who)).toEqual([idOf(A), idOf(B)]);
  });
});

describe("was die Gruppe sieht", () => {
  test("je Mitglied die öffentliche Kennung und fertige Ergebnisse, sonst nichts", async () => {
    // Alles, was im Konto bleiben muss, ist mit GEHEIM oder einer auffälligen Zahl markiert.
    for (const who of [A, B]) {
      await fill(who);
      await db.query("update public.weight_entries set note = 'GEHEIM Notiz', details = $1", [JSON.stringify({ photos: { front: "GEHEIM Foto" }, waist: 98.7 })]);
      await weigh(who, YESTERDAY, 91.3, "GEHEIM Notiz von gestern");
      await train(who, `${YESTERDAY}T08:00:00Z`, { name: "GEHEIM Training", sets: [{ exercise: "GEHEIM Übung", set: 1, reps: 7, weight: 123.5 }] });
    }
    await found(allMetrics);
    const answer = (await compare(A))!;
    expect(answer).toEqual([A, B].map((who) => ({
      id: idOf(who),
      steps: { days: 7, average: 8000 }, sleep_minutes: { days: 7, average: 410 }, resting_hr: { days: 7, average: 56 }, hrv_sdnn: { days: 7, average: 41 }, hrv_garmin: { days: 7, average: 61 },
      weight: { value: 80.4, day: TODAY }, gym: { week: 2, average: 0 },
    })));
    for (const secret of ["GEHEIM", "98.7", "91.3", "123.5", "7000", "9000", A, B, "aaa", "bbb"]) expect(JSON.stringify(answer)).not.toContain(secret);
  });

  test.each([...allMetrics.map((metric) => [metric]), ["steps", "gym"], ["resting_hr", "weight"]].map((agreed) => [agreed as GroupMetric[]]))("nur vereinbarte Messwerte, auch wenn alle anderen da sind: %j", async (agreed) => {
    for (const who of [A, B]) await fill(who);
    await found(agreed);
    for (const { id, ...values } of (await compare(B))!) {
      expect([idOf(A), idOf(B)]).toContain(id);
      expect(Object.keys(values).sort()).toEqual([...agreed].sort());
      expect(Object.values(values)).not.toContain(null);
    }
  });

  test("in zwei Gruppen gilt für jede nur, was dort vereinbart ist", async () => {
    for (const who of [A, B, C]) await fill(who);
    await found(["steps"], [A, B]);
    await found(["weight"], [C, A], SECOND);
    expect(await compare(A)).toEqual([A, B].map((who) => ({ id: idOf(who), steps: { days: 7, average: 8000 } })));
    expect(await compare(A, SECOND)).toEqual([C, A].map((who) => ({ id: idOf(who), weight: { value: 80.4, day: TODAY } })));
    expect([await compare(B, SECOND), await compare(C)]).toEqual([null, null]);
  });

  test("vier Mitglieder: jeder hat eigene Werte, die Reihenfolge ist für alle der Beitritt und dann der Platz", async () => {
    await found(["steps", "weight"], [A, B, C, D]);
    for (const [who, value] of [[A, 1000], [B, 2000], [C, 3000]] as const) await store(who, inARow("steps", week(value, 0)));
    await weigh(B, TODAY, 70);
    await weigh(D, YESTERDAY, 90);
    // D ist am längsten dabei, B und C sind es gleich lang, A kam zuletzt.
    await db.query("update public.group_members set joined_at = now() - case person_id when $1 then interval '1 day' when $2 then interval '3 days' else interval '2 days' end", [A, D]);
    const expected = [
      { id: idOf(D), steps: { days: 0, average: null }, weight: { value: 90, day: YESTERDAY } },
      { id: idOf(B), steps: { days: 7, average: 2000 }, weight: { value: 70, day: TODAY } },
      { id: idOf(C), steps: { days: 7, average: 3000 }, weight: null },
      { id: idOf(A), steps: { days: 7, average: 1000 }, weight: null },
    ];
    for (const who of [A, B, C, D]) expect(await compare(who)).toEqual(expected);
  });

  test("der Aufruf liest nur: Er geht auch dort, wo Schreiben und Sperren verboten sind", async () => {
    // „s“ heißt stable. Supabase führt so eine Funktion immer ohne Schreibrechte aus.
    expect((await db.query("select provolatile as kind from pg_proc where proname = 'compare_group'")).rows).toEqual([{ kind: "s" }]);
    await fill(A);
    await found(allMetrics);
    await db.transaction(async (tx) => {
      await tx.exec("set transaction read only");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A })]);
      expect((await tx.query<{ answer: unknown[] }>("select public.compare_group($1) as answer", [GROUP])).rows[0]!.answer).toHaveLength(2);
    });
  });
});

describe("Tagesmesswerte", () => {
  beforeEach(() => found(["steps", "sleep_minutes", "resting_hr", "hrv_sdnn", "hrv_garmin"]));

  test("ab sieben Tagen gibt es einen Schnitt, vorher nur die Zahl der Tage: Sonst ließe sich der Wert eines einzelnen Tages zurückrechnen", async () => {
    expect(await shown("steps")).toEqual({ days: 0, average: null });
    for (const [index, average] of [null, null, null, null, null, null, 8000, 8000].entries()) {
      await store(A, [{ day: shiftDay(TODAY, -index), metric: "steps", source: "apple", value: 8000 }]);
      expect(await shown("steps")).toEqual({ days: index + 1, average });
    }
  });

  test("mehrere Quellen am selben Tag sind ein Tag", async () => {
    for (const source of ["apple", "garmin", "manual"]) await store(A, inARow("steps", [8000, 8000], TODAY, source));
    expect(await shown("steps")).toEqual({ days: 2, average: null });
  });

  test("der Zeitraum sind 30 Tage mit heute, davor und danach zählt nichts", async () => {
    const steps = (day: string) => store(A, [{ day, metric: "steps", source: "apple", value: 8000 }]);
    for (const outside of [shiftDay(TODAY, -30), TOMORROW, "infinity"]) await steps(outside);
    expect(await shown("steps")).toEqual({ days: 0, average: null });
    await steps(shiftDay(TODAY, -29));
    expect(await shown("steps")).toEqual({ days: 1, average: null });
    await steps(TODAY);
    expect(await shown("steps")).toEqual({ days: 2, average: null });
  });

  test("je Tag zählt dieselbe Quelle wie in der eigenen Ansicht", async () => {
    // Jede Zusammenstellung kommt an einem Tag vor, in wechselnder Reihenfolge. Zwischen den Quellen liegen 50 Schläge, eine falsche fällt also auf.
    const mixes = [["garmin", "apple", "manual"], ["apple", "manual"], ["garmin", "manual"], ["garmin", "apple"], ["garmin"], ["apple"], ["manual"]];
    const base: Record<string, number> = { manual: 40, apple: 90, garmin: 140 };
    const rows = mixes.flatMap((sources, index) => sources.map((source) => ({ day: shiftDay(TODAY, -index), metric: "resting_hr", source, value: base[source]! + index })));
    await store(A, [...rows, ...inARow("hrv_sdnn", [300, 300, 300], TODAY, "manual")]);
    const chosen = choose(rows, "resting_hr").map(({ value }) => value);
    expect(chosen).toHaveLength(mixes.length);
    expect(await shown("resting_hr")).toEqual({ days: mixes.length, average: Math.round(chosen.reduce((sum, value) => sum + value, 0) / chosen.length) });
  });

  test.each([
    ["steps", 7000, 7349, 7000], ["steps", 7000, 7350, 7100], ["steps", 4, 5, 0],
    ["sleep_minutes", 430, 447, 430], ["sleep_minutes", 430, 447.5, 435],
    ["resting_hr", 55, 58.4, 55], ["resting_hr", 55, 58.5, 56],
    ["hrv_sdnn", 41, 44.4, 41], ["hrv_sdnn", 41, 44.5, 42],
    ["hrv_garmin", 61, 64.4, 61], ["hrv_garmin", 61, 64.5, 62],
  ] as const)("gerundet, damit kein genauer Wert hinausgeht: %s sechsmal %d und einmal %d ergibt %i", async (metric, usual, last, average) => {
    await store(A, inARow(metric, [...Array<number>(6).fill(usual), last]));
    expect(await shown(metric)).toEqual({ days: 7, average });
  });
});

describe("Gewicht", () => {
  beforeEach(() => found(["weight"]));

  test("ohne Eintrag und nur mit künftigen: keine Angabe", async () => {
    expect(await shown("weight")).toBeNull();
    for (const day of [TOMORROW, "infinity"]) await weigh(A, day, 80);
    expect(await shown("weight")).toBeNull();
  });

  test("was Apple als Gewicht schickt, gehört nicht dazu", async () => {
    await store(A, inARow("weight", [99, 99, 99]));
    expect(await shown("weight")).toBeNull();
  });

  test("nur die neueste Zahl bis heute, auch wenn sie alt ist, auf eine Nachkommastelle", async () => {
    await weigh(A, TOMORROW, 60);
    await weigh(A, "2025-03-01", 90.04);
    expect(await shown("weight")).toEqual({ value: 90, day: "2025-03-01" });
    await weigh(A, YESTERDAY, 80.45);
    expect(await shown("weight")).toEqual({ value: 80.5, day: YESTERDAY });
    await weigh(A, TODAY, 80.449);
    expect(await shown("weight")).toEqual({ value: 80.4, day: TODAY });
  });
});

describe("Gym", () => {
  beforeEach(() => found(["gym"]));

  test("zweimal am selben Tag zählt einmal, in dieser Woche und im Schnitt", async () => {
    for (const time of ["2026-01-06T06:00:00Z", "2026-01-06T18:00:00Z", "2026-01-13T06:00:00Z", "2026-01-13T18:00:00Z", "2026-01-14T06:00:00Z"]) await train(A, time);
    expect(await shown("gym")).toEqual({ week: 2, average: 0.3 });
  });

  test("die Woche beginnt am Montag um Mitternacht", async () => {
    await train(A, "2026-01-11T22:59:59Z"); // Sonntag, 23:59:59 Uhr in Berlin
    expect(await shown("gym")).toEqual({ week: 0, average: 0.3 });
    await train(A, "2026-01-11T23:00:00Z");
    expect(await shown("gym")).toEqual({ week: 1, average: 0.3 });
  });

  test("der Schnitt nimmt die vier vollen Wochen vor dieser, nicht mehr", async () => {
    await train(A, "2025-12-14T12:00:00Z");
    expect(await shown("gym")).toEqual({ week: 0, average: 0 });
    for (const [day, average] of [["2025-12-15", 0.3], ["2025-12-22", 0.5], ["2025-12-29", 0.8], ["2026-01-11", 1]] as const) {
      await train(A, `${day}T12:00:00Z`);
      expect(await shown("gym")).toEqual({ week: 0, average });
    }
  });

  test("es zählt der Tag dort, wo das Training war", async () => {
    await train(A, "2026-01-12T07:30:00Z", { zone: "America/Los_Angeles" }); // dort noch Sonntag, 23:30 Uhr
    expect(await shown("gym")).toEqual({ week: 0, average: 0.3 });
    await train(A, "2026-01-11T12:30:00Z", { zone: "Pacific/Auckland" }); // dort schon Montag, 1:30 Uhr
    expect(await shown("gym")).toEqual({ week: 1, average: 0.3 });
    await train(A, "2026-01-12T18:00:00Z"); // auch ein Montag
    expect(await shown("gym")).toEqual({ week: 1, average: 0.3 });
  });

  test("wo schon morgen ist, zählt ein Training heute noch nicht", async () => {
    await train(A, "2026-01-14T11:30:00Z", { zone: "Pacific/Auckland" }); // dort schon Donnerstag, 0:30 Uhr
    expect(await shown("gym")).toBeNull();
    await train(A, "2026-01-12T18:00:00Z");
    expect(await shown("gym")).toEqual({ week: 1, average: 0 });
  });

  test("nie im Gym heißt keine Angabe, 0 gibt es nur mit einem früheren Training", async () => {
    expect(await shown("gym")).toBeNull();
    for (const time of ["2026-01-14T12:00:01Z", "2026-01-15T12:00:00Z"]) await train(A, time); // noch nicht gewesen
    expect(await shown("gym")).toBeNull();
    await train(A, "2024-05-01T12:00:00Z");
    expect(await shown("gym")).toEqual({ week: 0, average: 0 });
  });

  test("Zuhause, Laufen und eigene Pläne ohne Gewichte sind kein Gym", async () => {
    for (const program of ["zuhause", "lauf", "gymnastik"]) await train(A, "2026-01-13T12:00:00Z", { program });
    await train(A, "2026-01-13T12:00:00Z", { program: "eigen", sets: [{ exercise: "liegestuetz", set: 1, reps: 10 }, { exercise: "liegestuetz", set: 2, reps: 10, weight: 0 }] });
    expect(await shown("gym")).toBeNull();
  });

  test("ein eigener Plan zählt, sobald ein Satz Gewicht hat", async () => {
    await train(A, "2026-01-13T12:00:00Z", { program: "eigen", sets: [{ exercise: "liegestuetz", set: 1, reps: 10 }, ...LOADED] });
    expect(await shown("gym")).toEqual({ week: 1, average: 0 });
  });

  test("ohne Gewichte gespeichert zählt ein Training aus dem Plan „Gym“ trotzdem", async () => {
    await train(A, "2026-01-13T12:00:00Z", { sets: [{ exercise: "plank", set: 1, seconds: 60 }] });
    expect(await shown("gym")).toEqual({ week: 1, average: 0 });
  });
});

describe("was Mitglieder an der App vorbei speichern können, legt den Vergleich für die anderen nicht lahm", () => {
  const broken = [null, true, 5, "GEHEIM", [], {}, { weight: null }, { weight: "100" }, { weight: "GEHEIM" }, { weight: true }, { weight: -5 }, { weight: {} }, { weight: [] }, { Weight: 100 }, { set: { weight: 100 } }];

  beforeEach(async () => {
    await found(["weight", "gym"]);
    await train(B, "2026-01-13T12:00:00Z");
  });
  const others = async () => (await compare(B))![1];

  test("Sätze mit unerwartetem Inhalt sind kein Gewicht", async () => {
    for (const [index, set] of broken.entries()) await train(A, `2026-01-13T0${index % 10}:00:00Z`, { program: "eigen", sets: [set] });
    await train(A, "2026-01-13T12:00:00Z", { program: "eigen", sets: broken });
    expect(await shown("gym")).toBeNull();
    expect(await others()).toEqual({ id: idOf(B), weight: null, gym: { week: 1, average: 0 } });
  });

  test("daneben zählt ein gültiger Satz", async () => {
    await train(A, "2026-01-13T12:00:00Z", { program: "eigen", sets: [...broken, ...LOADED] });
    expect(await shown("gym")).toEqual({ week: 1, average: 0 });
  });

  test("Zeiten am Ende des Kalenders scheitern nicht am Umrechnen", async () => {
    // Bei der ersten liefe der Tag in dieser Zeitzone über das letzte Datum hinaus, das Postgres kennt.
    for (const time of ["294276-12-31T23:59:59Z", "infinity"]) await train(A, time, { zone: "Pacific/Kiritimati" });
    await weigh(A, "infinity", 80);
    expect(await shown("gym")).toBeNull();
    expect(await others()).toEqual({ id: idOf(B), weight: null, gym: { week: 1, average: 0 } });
    await train(A, "2000-01-01T00:00:00Z", { zone: "America/Los_Angeles" });
    expect(await shown("gym")).toEqual({ week: 0, average: 0 });
  });
});

// Der Tag wechselt um Mitternacht in Berlin, im Winter um 23 Uhr und im Sommer um 22 Uhr UTC. Am 29. März und am 25. Oktober 2026 wird die Uhr umgestellt, beides sind Sonntage.
// Das steht am Schluss, weil die Uhr hier weitergeht.
test.each([
  ["2026-01-14T22:59:59Z", "2026-01-14", 3], ["2026-01-14T23:00:00Z", "2026-01-15", 3],
  ["2026-01-18T22:59:59Z", "2026-01-18", 7], ["2026-01-18T23:00:00Z", "2026-01-19", 0],
  ["2026-03-28T22:59:59Z", "2026-03-28", 6], ["2026-03-28T23:00:00Z", "2026-03-29", 6],
  ["2026-03-29T21:59:59Z", "2026-03-29", 7], ["2026-03-29T22:00:00Z", "2026-03-30", 0],
  ["2026-10-24T21:59:59Z", "2026-10-24", 6], ["2026-10-24T22:00:00Z", "2026-10-25", 6],
  ["2026-10-25T22:59:59Z", "2026-10-25", 7], ["2026-10-25T23:00:00Z", "2026-10-26", 0],
])("um %s ist heute der %s", async (time, today, week) => {
  vi.setSystemTime(new Date(time));
  await found(["steps", "weight", "gym"]);
  // 1000 Schritte am Tag vor dem Zeitraum, dann jeden Tag 1000 mehr, auch morgen noch. So verrät der Schnitt, welche 30 Tage zählen.
  await store(A, inARow("steps", Array.from({ length: 32 }, (_, index) => 1000 * (index + 1)), shiftDay(today, 1)));
  for (const [index, day] of [shiftDay(today, -1), today, shiftDay(today, 1)].entries()) await weigh(A, day, 71 + index);
  // Jeden Tag mittags im Gym. Kurz nach Mitternacht ist das Training von heute noch nicht gewesen.
  for (let ago = -1; ago <= 40; ago++) await train(A, `${shiftDay(today, -ago)}T12:00:00Z`);
  expect((await compare(A))![0]).toEqual({ id: idOf(A), steps: { days: 30, average: 16500 }, weight: { value: 72, day: today }, gym: { week, average: 7 } });
});
