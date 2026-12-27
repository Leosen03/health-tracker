import { expect, test } from "vitest";
import { muscleSets } from "./last";
import { addItem, newItem, parseDraft, parsePlan, toProgram } from "./plaene";
import { type PlanItem, daysOf, partsOf, programs, secondsOf } from "./programme";
import { catalog, exerciseOf } from "./uebungen";
import { MOST, type Wishes, extraPerDay, suggestPlan } from "./vorschlag";
import { rotationOf, sessionOf, weekPlan } from "./woche";

const ID = "00000000-0000-4000-8000-0000000000a1";
const bench = { exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 };
const plan = (change: object = {}) => ({ id: ID, name: "Mein Plan", days: [{ name: "Tag 1", items: [bench] }], ...change });
const day = (items: unknown[], name = "Tag 1") => plan({ days: [{ name, items }] });
const many = (count: number, change: object = {}) => day(catalog.slice(0, count).map(({ key }) => ({ ...newItem(key), sets: 1, ...change })));

test("ein sauberer Plan bleibt, wie er ist, fremde Felder fallen weg", () => {
  expect(parsePlan({ ...plan({ name: "  Mein Plan " }), person_id: "x", days: [{ name: "Tag 1", weekday: "x", items: [{ ...bench, notiz: "x" }] }] })).toEqual({ plan: plan() });
});

test("jede Grenze: erlaubt und knapp daneben", () => {
  const good = [
    plan({ name: "x".repeat(40) }), plan({ days: Array(7).fill(plan().days[0]) }), many(20), many(10, { sets: 10 }),
    day([{ ...bench, sets: 10, from: 1, to: 100, rest: 600 }]), day([{ ...bench, from: 8, to: 8, rest: 0 }]),
    day([{ exercise: "unterarmstuetz", sets: 1, from: 5, to: 3600, rest: 0 }]), day([{ ...newItem("laufen"), finish: true }]),
  ];
  for (const one of good) expect(parsePlan(one), JSON.stringify(one).slice(0, 90)).toHaveProperty("plan");
  const bad = [
    null, undefined, "x", {}, plan({ id: "x" }), plan({ name: " " }), plan({ name: "x".repeat(41) }), plan({ name: 5 }), plan({ days: [] }), plan({ days: Array(8).fill(plan().days[0]) }), plan({ days: [null] }), plan({ days: "x" }),
    day([]), day([bench], ""), day([bench, bench]), many(21), many(11, { sets: 10 }), day([null]), day([{ ...bench, exercise: "erfunden" }]),
    ...[{ sets: 0 }, { sets: 11 }, { sets: 1.5 }, { from: 0 }, { to: 101 }, { from: 13 }, { rest: -1 }, { rest: 601 }, { rest: "90" }].map((change) => day([{ ...bench, ...change }])),
    day([{ exercise: "unterarmstuetz", sets: 1, from: 4, to: 45, rest: 0 }]),
  ];
  for (const one of bad) expect(parsePlan(one), JSON.stringify(one)?.slice(0, 90)).toHaveProperty("error");
});

test("fertige Programme lassen sich als eigener Plan übernehmen", () => {
  for (const program of programs) expect(parsePlan(plan({ days: program.days })), program.name).toHaveProperty("plan");
});

test("ein eigener Plan gilt genau so, wie er dasteht, und seine Tage wechseln sich ab", () => {
  const own = toProgram({ ...plan(), days: [1, 2, 3].map((number) => ({ name: `Tag ${number}`, items: [bench] })) });
  expect(daysOf(own)).toHaveLength(3);
  expect(sessionOf(own, 0, "lose", 20)).toEqual([bench]);
  const days = (chosen: number[]) => weekPlan(chosen, "2026-12-21", rotationOf(chosen, own)).map(({ day: index }) => index);
  expect(days([0, 2, 4])).toEqual([0, 1, 2]);
  expect(new Set(days([0, 1])).size).toBe(2);
  expect(days([0, 1, 2, 3, 4, 5])).toEqual([0, 1, 2, 0, 1, 2]);
});

const wishes: Wishes[] = (["build", "lose", "keep"] as const).flatMap((goal) => (["gym", "zuhause"] as const).flatMap((place) => (["new", "used"] as const).flatMap((level) =>
  Array.from({ length: MOST }, (_, index) => index + 1).flatMap((count) => [20, 45, 60, 90].flatMap((minutes) => [true, false].map((runs) => ({ goal, place, level, count, minutes, runs })))))));
test("jeder Vorschlag lässt sich speichern, hält die Zeit ein und braucht zuhause keine Geräte", () => {
  for (const wish of wishes) {
    const name = JSON.stringify(wish);
    const days = suggestPlan(wish);
    expect(parsePlan(plan({ days })), name).toHaveProperty("plan");
    for (const { items } of days) {
      const { warmup, work, finish, stretch } = partsOf(items);
      expect(warmup.length > 0 && stretch.length > 0 && work.length >= 2, name).toBe(true);
      expect(finish.length > 0, name).toBe(wish.goal === "lose" && !wish.runs);
      expect(secondsOf(items) / 60, name).toBeLessThanOrEqual(wish.minutes + 2);
      if (wish.place === "zuhause") for (const { exercise } of items) expect(exerciseOf(exercise)!.equipment, name).toBe("body");
    }
  }
});

test.each(["gym", "zuhause"] as const)("Aufbau mit viermal einer Stunde, %s: jeder große Muskel bekommt genug Sätze", (place) => {
  for (const level of ["new", "used"] as const) {
    const sets = muscleSets(suggestPlan({ goal: "build", place, level, count: 4, minutes: 60, runs: false }).flatMap(({ items }) => items));
    for (const muscle of ["chest", "lats", "quads", "glutes", "hamstrings", "shoulders"] as const) expect(sets[muscle], `${level} ${muscle}`).toBeGreaterThanOrEqual(8);
  }
});

test("eine neue Übung kommt ans Ende ihres Teils, das Dehnen bleibt hinten", () => {
  const order = ["dehnen-brust", "bankdruecken", "laufen", "armkreisen", "kniebeuge"].reduce<PlanItem[]>(addItem, []).map(({ exercise }) => exercise);
  expect(order).toEqual(["armkreisen", "bankdruecken", "kniebeuge", "laufen", "dehnen-brust"]);
});

test("ein Entwurf darf unfertig sein, Fremdes vom Gerät stört nicht", () => {
  const id = "00000000-0000-4000-8000-0000000000f0";
  expect(parseDraft({ id, name: "", days: [{ name: "", items: [] }] })).toEqual({ id, name: "", days: [{ name: "", items: [] }] });
  expect(parseDraft({ id, name: "x", days: [{ items: [newItem("bankdruecken"), { exercise: "weg" }, null] }] })!.days[0]!.items).toEqual([newItem("bankdruecken")]);
  for (const wrong of [null, "x", {}, { id: "1", name: "", days: [{}] }, { id, name: "", days: [] }]) expect(parseDraft(wrong)).toBeNull();
});

test("Läufe erhöhen den Verbrauch, mehr Trainings auch", () => {
  const body = { weight: 80, height: 180, age: 30 };
  const plan = suggestPlan({ goal: "build", place: "gym", level: "new", count: 3, minutes: 60, runs: false });
  const calm = extraPerDay(plan, 3, null, body);
  expect(calm).toBeGreaterThan(50);
  expect(calm).toBeLessThan(200);
  expect(extraPerDay(plan, 3, { count: 2, minutes: 30, days: [1, 5] }, body)).toBeGreaterThan(calm + 50);
  expect(extraPerDay(plan, 6, null, body)).toBeCloseTo(calm * 2, 5);
});

test("wer neu ist, bekommt höchstens vier Sätze je Übung", () => {
  for (const wish of wishes) if (wish.level === "new") for (const { items } of suggestPlan(wish)) expect(Math.max(...items.map(({ sets }) => sets)), JSON.stringify(wish)).toBeLessThanOrEqual(4);
});
