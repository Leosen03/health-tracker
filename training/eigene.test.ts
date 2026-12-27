import { expect, test } from "vitest";
import { hasStrength, stepsOf } from "./ablauf";
import { MAX_OWN, NAMELESS, type OwnShape, isOwn, keyFor, kinds, parseOwn, readOwn } from "./eigene";
import { parseWorkout } from "./eingabe";
import { measureOf, progressOf } from "./fortschritt";
import { metOf } from "./kalorien";
import { planLoad } from "./last";
import { muscleKeys } from "./muskeln";
import { MAX_DAYS, MAX_ITEMS, NAME, addItem, limits, newItem, parseDraft, parsePlan } from "./plaene";
import { partsOf } from "./programme";
import { isWeighted } from "./saetze";
import { adviceFor } from "./steigerung";
import { type Equipment, equipment, exerciseOf } from "./uebungen";

const ID = "00000000-0000-4000-8000-0000000000aa";
const PLAN = "00000000-0000-4000-8000-0000000000bb";
const shape: OwnShape = { equipment: "machine", kind: "reps", sides: false, main: ["glutes", "quads"], support: ["hamstrings"] };
const key = keyFor(ID, shape);

test("der Schlüssel trägt alles außer dem Namen, für jedes Gerät, jede Zählweise und jeden Muskel", () => {
  expect(key).toBe(`eigen-${ID}-dr-lm-n`);
  expect(readOwn(key)).toEqual({ key, name: NAMELESS, equipment: "machine", main: ["glutes", "quads"], support: ["hamstrings"], how: "" });
  for (const tool of Object.keys(equipment) as Equipment[]) for (const kind of Object.keys(kinds) as (keyof typeof kinds)[]) for (const sides of [true, false]) {
    const read = readOwn(keyFor(ID, { ...shape, equipment: tool, kind, sides }))!;
    expect([read.equipment, read.timed ?? false, read.sides ?? false, read.group]).toEqual([tool, kind !== "reps", sides && kind !== "cardio", kind === "cardio" ? "cardio" : undefined]);
  }
  for (const muscle of muscleKeys) expect(readOwn(keyFor(ID, { ...shape, main: [muscle], support: muscleKeys.filter((other) => other !== muscle) }))!.main).toEqual([muscle]);
});

test("die Reihenfolge beim Antippen ändert den Schlüssel nicht", () => {
  expect(keyFor(ID, { ...shape, main: ["quads", "glutes"] })).toBe(key);
});

test.each([
  "eigen-", `eigen-${ID}`, `eigen-${ID}-dr--n`, `eigen-${ID}-zr-l-`, `eigen-${ID}-dx-l-`, `eigen-${ID}-dr-l-l`, `eigen-${ID}-dr-ll-`, `eigen-${ID}-dr-lq-`,
  `eigen-1-dr-l-`, `x${key}`, `${key}/..`, `${key}\n`, `${key}<b>`,
])("Unsinn ist keine Übung: %j", (wrong) => {
  expect(readOwn(wrong)).toBeUndefined();
  expect(exerciseOf(wrong)).toBeUndefined();
  expect(parseOwn({ key: wrong, name: "Test" })).toEqual({ error: "Diese Übung lässt sich nicht speichern." });
});

test("ein Name muss sein und hat höchstens 40 Zeichen", () => {
  expect(parseOwn({ key, name: "  Hip Thrust\0 " })).toEqual({ key, name: "Hip Thrust" });
  for (const name of ["", "   ", "x".repeat(41), 5, undefined]) expect(parseOwn({ key, name })).toHaveProperty("error");
  for (const input of [null, "x", 5, undefined]) expect(parseOwn(input)).toHaveProperty("error");
  expect(MAX_OWN).toBeLessThan(1000);
});

test("Katalog und eigene Übungen kommen sich nicht in die Quere", () => {
  expect(isOwn("bankdruecken")).toBe(false);
  expect(isOwn(key)).toBe(true);
  expect(exerciseOf("bankdruecken")!.name).toBe("Bankdrücken");
  expect(exerciseOf(key)!.equipment).toBe("machine");
});

test("eine eigene Übung läuft durch Plan, Entwurf, Training, Verlauf und Empfehlung", () => {
  const items = addItem([newItem("armkreisen"), newItem("dehnen-huefte")], key);
  expect(items[1]).toEqual({ exercise: key, sets: 3, from: 8, to: 12, rest: 90 });
  const plan = { id: PLAN, name: "Mein Plan", days: [{ name: "Tag 1", items }] };
  expect(parsePlan(plan)).toEqual({ plan });
  expect(parseDraft(plan)).toEqual(plan);
  expect(planLoad(items)).toEqual({ glutes: 1, quads: 1, hamstrings: 0.5 });
  expect(isWeighted(key)).toBe(true);
  expect(hasStrength(stepsOf(items), items)).toBe(true);

  const now = new Date("2026-01-15T18:00:00Z");
  const sets = [1, 2, 3].map((set) => ({ exercise: key, set, reps: 12, weight: 80 }));
  const workout = { id: PLAN, startedAt: "2026-01-14T18:00:00.000Z", timeZone: "Europe/Berlin", seconds: 1800, name: "Tag 1", program: "eigen", goal: "build" as const, kcal: null, sets };
  expect(parseWorkout(workout, now)).toEqual({ workout });
  expect(measureOf(key)).toBe("best");
  expect(progressOf([workout])).toMatchObject([{ exercise: key, points: [{ weight: 80, reps: 12 }] }]);
  expect(adviceFor([workout], items[1]!, now)).toMatchObject({ kind: "raise" });
});

test("Ausdauer steht hinten und zählt nicht als Kraft", () => {
  const cardio = keyFor(ID, { ...shape, equipment: "cardio", kind: "cardio" });
  const items = addItem([newItem("bankdruecken"), newItem("dehnen-brust")], cardio);
  expect(items.map(({ exercise }) => exercise)).toEqual(["bankdruecken", cardio, "dehnen-brust"]);
  expect(partsOf(items).finish.map(({ exercise }) => exercise.key)).toEqual([cardio]);
  expect(metOf(exerciseOf(cardio)!)).toBe(5);
});

test("der größte Plan und das größte Training passen auch mit eigenen Übungen in die Tabelle", () => {
  const long = (index: number) => keyFor(`${ID.slice(0, -2)}${index + 10}`, { equipment: "body", kind: "time", sides: true, main: muscleKeys.slice(0, 8), support: muscleKeys.slice(8) });
  const [, sets] = limits.sets, [, seconds] = limits.seconds, [, rest] = limits.rest;
  const days = Array.from({ length: MAX_DAYS }, () => ({ name: "\"".repeat(NAME), items: Array.from({ length: MAX_ITEMS }, (_, index) => ({ exercise: long(index), sets, from: seconds, to: seconds, rest })) }));
  // Postgres schreibt nach jedem Doppelpunkt und Komma ein Leerzeichen.
  const stored = (value: unknown) => JSON.stringify(value, null, 1).replace(/\n\s*/g, " ").length;
  expect(stored(days)).toBeLessThanOrEqual(20_000);
  expect(stored(Array.from({ length: 100 }, (_, index) => ({ exercise: long(0), set: index + 1, seconds: 7200, side: "rechts" })))).toBeLessThanOrEqual(20_000);
});
