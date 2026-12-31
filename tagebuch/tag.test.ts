import { describe, expect, test } from "vitest";
import type { Entry, Field } from "./eintrag";
import { dayOf, daysOf, describeDay, pageOf, stateOf } from "./tag";

// Erfundene Einträge. Im Januar liegt Berlin eine Stunde vor UTC.
const DAY = "2026-01-15";
const SAUNA = "00000000-0000-4000-8000-0000000000f1";
const SCREEN = "00000000-0000-4000-8000-0000000000f2";
const fields: Field[] = [{ id: SAUNA, name: "Sauna", type: "boolean", archived: true }, { id: SCREEN, name: "Bildschirmzeit", type: "number", archived: false }];
let count = 0;
const row = (occurred_at: string, values: Partial<Entry> = {}): Entry => ({
  id: `00000000-0000-4000-8000-${String(++count).padStart(12, "0")}`, occurred_at, time_zone: "Europe/Berlin",
  mood: null, energy: null, stress: null, caffeine_mg: null, drink: null, alcohol_drinks: null, breathing_minutes: null, meditation_minutes: null, note: null, custom: {}, ...values,
});
const steps = (rows: Entry[], day = DAY) => stateOf(rows, day).ratings.mood.map(({ time, value }) => [time, value]);

describe("Seiten mit letzten Tagen", () => {
  const days = (page: ReturnType<typeof pageOf>) => daysOf(page.rows);
  const rows = ["2026-01-15T08:00:00Z", "2026-01-14T20:00:00Z", "2026-01-14T08:00:00Z", "2026-01-13T20:00:00Z"].map((at) => row(at, { mood: 3 }));

  test("passt alles, gibt es keine weitere Seite", () => {
    expect(pageOf(rows, { count: 3, cut: false })).toEqual({ rows, older: undefined });
    expect(pageOf([], { count: 3, cut: false })).toEqual({ rows: [], older: undefined });
  });

  test("die nächste Seite beginnt vor dem ältesten gezeigten Tag, und kein Tag fehlt oder kommt doppelt", () => {
    const first = pageOf(rows, { count: 2, cut: false });
    expect([days(first), first.older]).toEqual([["2026-01-15", "2026-01-14"], "2026-01-14"]);
    const second = pageOf(rows, { count: 2, cut: false, before: first.older });
    expect([days(second), second.older]).toEqual([["2026-01-13"], undefined]);
  });

  test("ein Tag, von dem vielleicht Zeilen fehlen, kommt erst auf die nächste Seite", () => {
    const page = pageOf(rows, { count: 3, cut: true });
    expect([days(page), page.older]).toEqual([["2026-01-15"], "2026-01-15"]);
  });

  test("hat ein Tag mehr Zeilen, als auf einmal gelesen werden, geht es trotzdem weiter", () => {
    expect(pageOf(rows.slice(0, 1), { count: 3, cut: true })).toEqual({ rows: rows.slice(0, 1), older: "2026-01-15" });
  });
});

describe("Stufen", () => {
  test("es gilt der letzte Wert, davor steht der Verlauf, egal in welcher Reihenfolge die Zeilen kommen", () => {
    expect(steps([row(`${DAY}T17:05:00Z`, { mood: 3 }), row(`${DAY}T07:10:00Z`, { mood: 4 })])).toEqual([["08:10", 4], ["18:05", 3]]);
  });

  test("derselbe Wert noch einmal ist keine Änderung, hin und zurück schon", () => {
    const [morning, noon] = [row(`${DAY}T07:10:00Z`, { mood: 4 }), row(`${DAY}T11:00:00Z`, { mood: 4 })];
    expect(steps([morning, noon])).toEqual([["08:10", 4]]);
    expect(steps([morning, row(`${DAY}T10:00:00Z`, { mood: 2 }), noon])).toEqual([["08:10", 4], ["11:00", 2], ["12:00", 4]]);
  });

  test("jede Stufe hat ihren eigenen Verlauf", () => {
    const { ratings } = stateOf([row(`${DAY}T07:00:00Z`, { mood: 4, energy: 2 }), row(`${DAY}T09:00:00Z`, { energy: 3 })], DAY);
    expect([ratings.mood.length, ratings.energy.length, ratings.stress.length]).toEqual([1, 2, 0]);
  });
});

describe("Getränke, Übungen und Summen", () => {
  test("ein Getränk hat seinen Namen, ältere und frei eingetippte haben keinen", () => {
    const rows = [row(`${DAY}T07:10:00Z`, { caffeine_mg: 90 }), row(`${DAY}T11:30:00Z`, { caffeine_mg: 80, drink: "Espresso" })];
    expect(stateOf(rows, DAY).drinks.map(({ name }) => name)).toEqual([null, "Espresso"]);
  });

  test("jedes Getränk behält seine Uhrzeit, zusammen ergeben sie die Summe", () => {
    const [coffee, espresso] = [row(`${DAY}T07:10:00Z`, { caffeine_mg: 90 }), row(`${DAY}T11:30:00Z`, { caffeine_mg: 80 })];
    const { drinks, caffeine } = stateOf([espresso, coffee], DAY);
    expect(drinks).toMatchObject([{ id: coffee.id, time: "08:10", amount: 90 }, { id: espresso.id, time: "12:30", amount: 80 }]);
    expect(caffeine).toBe(170);
  });

  test("Alkohol und Minuten zählen zusammen, ohne Rundungsreste", () => {
    const state = stateOf([
      row(`${DAY}T18:00:00Z`, { alcohol_drinks: 0.1 }), row(`${DAY}T19:00:00Z`, { alcohol_drinks: 0.2 }),
      row(`${DAY}T07:00:00Z`, { breathing_minutes: 3 }), row(`${DAY}T08:00:00Z`, { breathing_minutes: 5 }), row(`${DAY}T09:00:00Z`, { meditation_minutes: 10 }),
    ], DAY);
    expect([state.alcohol, state.breathing, state.meditation]).toEqual([0.3, 8, 10]);
    expect(state.exercises.map(({ what, amount, time }) => [what, amount, time])).toEqual([["breathing_minutes", 3, "08:00"], ["breathing_minutes", 5, "09:00"], ["meditation_minutes", 10, "10:00"]]);
  });

  test("eine eingetragene 0 ist eine Angabe, nichts Eingetragenes bleibt leer", () => {
    expect(stateOf([row(`${DAY}T07:00:00Z`, { alcohol_drinks: 0 })], DAY)).toMatchObject({ alcohol: 0, caffeine: null, breathing: null, note: null });
    expect(stateOf([row(`${DAY}T07:00:00Z`, { caffeine_mg: 0 })], DAY)).toMatchObject({ caffeine: 0, drinks: [{ amount: 0 }] });
  });
});

test("ein leerer Tag hat nichts, auch keine 0", () => {
  expect(stateOf([], DAY)).toEqual({ day: DAY, ratings: { mood: [], energy: [], stress: [] }, drinks: [], exercises: [], caffeine: null, alcohol: null, breathing: null, meditation: null, note: null, custom: {} });
});

describe("alte Einträge mit mehreren Werten in einer Zeile", () => {
  const old = [
    row(`${DAY}T07:10:00Z`, { mood: 4, stress: 2, caffeine_mg: 170, alcohol_drinks: 0.5, note: "Zeile 1\nZeile 2", custom: { [SAUNA]: true, [SCREEN]: 2.5 } }),
    row(`${DAY}T19:00:00Z`, { mood: 2, note: "Abends", custom: { [SCREEN]: 4 } }),
  ];
  test("alles steht an seiner Stelle", () => {
    expect(stateOf(old, DAY)).toMatchObject({
      ratings: { mood: [{ value: 4, time: "08:10" }, { value: 2, time: "20:00" }], energy: [], stress: [{ value: 2, time: "08:10" }] },
      drinks: [{ id: old[0]!.id, amount: 170, time: "08:10" }], caffeine: 170, alcohol: 0.5,
    });
  });
  test("mehrere Notizen gehen nicht verloren, bei eigenen Feldern gilt der letzte Wert", () => {
    expect(stateOf(old, DAY)).toMatchObject({ note: "Zeile 1\nZeile 2\nAbends", custom: { [SAUNA]: true, [SCREEN]: 4 } });
  });
});

describe("welcher Tag", () => {
  test("Mitternacht trennt, auf die Sekunde genau", () => {
    const rows = [row("2026-01-14T23:00:00Z", { mood: 1 }), row("2026-01-15T22:59:59Z", { mood: 2 }), row("2026-01-15T23:00:00Z", { mood: 3 })];
    expect(steps(rows, "2026-01-14")).toEqual([]);
    expect(steps(rows)).toEqual([["00:00", 1], ["23:59", 2]]);
    expect(steps(rows, "2026-01-16")).toEqual([["00:00", 3]]);
  });

  test("bei der Zeitumstellung zählt der Zeitpunkt, nicht die angezeigte Uhrzeit", () => {
    // Am 25.10.2026 gibt es 2:30 Uhr zweimal, und der Tag hat 25 Stunden. Am 29.03.2026 fehlt die Stunde nach 2 Uhr.
    const autumn = [row("2026-10-25T01:10:00Z", { mood: 5 }), row("2026-10-25T00:30:00Z", { mood: 3 }), row("2026-10-24T22:00:00Z", { mood: 1 }), row("2026-10-25T22:59:00Z", { mood: 2 }), row("2026-10-25T23:00:00Z", { mood: 4 })];
    expect(steps(autumn, "2026-10-25")).toEqual([["00:00", 1], ["02:30", 3], ["02:10", 5], ["23:59", 2]]);
    const spring = [row("2026-03-28T23:00:00Z", { mood: 1 }), row("2026-03-29T01:00:00Z", { mood: 2 }), row("2026-03-29T21:59:00Z", { mood: 3 }), row("2026-03-29T22:00:00Z", { mood: 4 })];
    expect(steps(spring, "2026-03-29")).toEqual([["00:00", 1], ["03:00", 2], ["23:59", 3]]);
  });

  test("der Tag gilt am Ort des Eintrags, auch mit Komma-Sekunden und anderer Schreibweise der Zeit", () => {
    const away = row("2026-01-15T04:30:00.123456+00:00", { mood: 5, time_zone: "America/New_York" });
    expect(dayOf(away)).toBe("2026-01-14");
    expect(steps([away], "2026-01-14")).toEqual([["23:30", 5]]);
    expect(steps([away])).toEqual([]);
  });

  test("alle Tage mit Einträgen, der neueste zuerst und jeder einmal", () => {
    expect(daysOf([row("2026-01-13T10:00:00Z"), row("2026-01-15T10:00:00Z"), row("2026-01-13T12:00:00Z")])).toEqual(["2026-01-15", "2026-01-13"]);
  });
});

describe("Kurzfassung für die Liste", () => {
  const text = (rows: Entry[]) => describeDay(stateOf(rows, DAY), fields);
  test("nennt bei geänderten Stufen den vorigen Wert und zählt zusammen", () => {
    expect(text([
      row(`${DAY}T07:10:00Z`, { mood: 5, energy: 3, caffeine_mg: 90 }), row(`${DAY}T10:00:00Z`, { mood: 4 }), row(`${DAY}T17:05:00Z`, { mood: 3 }),
      row(`${DAY}T11:00:00Z`, { caffeine_mg: 80 }), row(`${DAY}T19:00:00Z`, { alcohol_drinks: 1, breathing_minutes: 5, note: "geheim", custom: { [SAUNA]: true } }),
    ])).toEqual(["Stimmung mittel (geändert, vorher gut)", "Energie mittel", "Koffein 170 mg", "Alkohol 1 Glas", "Atemübung 5 Minuten", "Sauna ja"]);
  });
  test("ohne Werte bleibt sie leer, die Notiz steht extra", () => expect(text([row(`${DAY}T07:10:00Z`, { note: "geheim" })])).toEqual([]));
});
