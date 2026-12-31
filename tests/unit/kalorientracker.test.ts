import { describe, expect, test } from "vitest";
import { mealGoal, kcalOn, glassesOf, lessWater, weekOf, weightOn } from "../../ernaehrung/kalorientracker";
import { mealKeys } from "../../ernaehrung/mahlzeit";

const BERLIN = "Europe/Berlin";

describe("Tagesziel je Mahlzeit", () => {
  test("30, 40, 25 und 5 Prozent", () => {
    expect(mealKeys.map((meal) => mealGoal(2100, meal))).toEqual([630, 840, 525, 105]);
    expect(mealKeys.map((meal) => mealGoal(1999, meal))).toEqual([600, 800, 500, 100]);
  });

  test("ohne Tagesziel hat auch keine Mahlzeit eins, und ein winziges Ziel wird nicht zu 0", () => {
    expect(mealKeys.map((meal) => mealGoal(null, meal))).toEqual([null, null, null, null]);
    expect(mealGoal(1, "snack")).toBe(1);
  });
});

describe("Woche", () => {
  test("beginnt am Montag, auch über Monat, Jahr und Zeitumstellung hinweg", () => {
    const newYear = ["2025-12-29", "2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"];
    for (const day of newYear) expect(weekOf(day)).toEqual(newYear);
    expect(weekOf("2026-03-29")).toEqual(["2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29"]);
  });

  const eaten = (occurredAt: string, kcal: number | null, timeZone = BERLIN) => ({ occurredAt, timeZone, kcal });

  test("zählt jeden Eintrag zum Tag an seinem Ort", () => {
    const list = [eaten("2026-01-14T22:59:00Z", 100), eaten("2026-01-14T23:00:00Z", 200), eaten("2026-01-15T23:30:00Z", 400), eaten("2026-01-16T01:00:00Z", 800, "America/New_York")];
    expect(kcalOn(list, "2026-01-14")).toEqual({ value: 100, missing: 0, count: 1 });
    expect(kcalOn(list, "2026-01-15")).toEqual({ value: 1000, missing: 0, count: 2 });
  });

  test("ein leerer Tag und fehlende Angaben sind nicht 0", () => {
    expect(kcalOn([], "2026-01-15")).toEqual({ value: null, missing: 0, count: 0 });
    expect(kcalOn([eaten("2026-01-15T10:00:00Z", null)], "2026-01-15")).toEqual({ value: null, missing: 1, count: 1 });
    expect(kcalOn([eaten("2026-01-15T10:00:00Z", null), eaten("2026-01-15T10:00:00Z", 0.1), eaten("2026-01-15T10:00:00Z", 0.2)], "2026-01-15")).toEqual({ value: 0.3, missing: 1, count: 3 });
  });
});

describe("Wasser in Gläsern", () => {
  test("nur volle Gläser zählen, das Ziel wird aufgerundet", () => {
    expect(glassesOf(0, 2750)).toEqual({ full: 0, goal: 11 });
    expect(glassesOf(1000, 2750)).toEqual({ full: 4, goal: 11 });
    expect(glassesOf(999.9, 2000)).toEqual({ full: 3, goal: 8 });
    expect(glassesOf(500, 2100)).toEqual({ full: 2, goal: 9 });
    expect(glassesOf(500, null)).toEqual({ full: 2, goal: null });
  });

  const drunk = (id: string, amount: number) => ({ id, amount });

  test("ein Glas weniger nimmt das letzte Glas weg", () => {
    expect(lessWater([drunk("a", 250), drunk("b", 250), drunk("c", 500)])).toEqual({ id: "b", rest: null });
  });

  test("ohne einzelnes Glas wird der letzte größere Eintrag kleiner", () => {
    expect(lessWater([drunk("a", 500), drunk("b", 750), drunk("c", 100)])).toEqual({ id: "b", rest: 500 });
    expect(lessWater([drunk("a", 250.3)])).toEqual({ id: "a", rest: 0.3 });
  });

  test("kleinere Mengen bleiben unangetastet, unter 0 geht es nie", () => {
    expect(lessWater([])).toBeNull();
    expect(lessWater([drunk("a", 100), drunk("b", 200)])).toBeNull();
  });
});

describe("Gewicht zum Tag", () => {
  const list = [{ day: "2026-01-10", value: 76 }, { day: "2026-01-15", value: 75.5 }, { day: "2026-01-16", value: 75 }];
  test("das letzte bis zu diesem Tag, nie ein späteres", () => {
    expect(weightOn(list, "2026-01-15")).toEqual({ day: "2026-01-15", value: 75.5 });
    expect(weightOn(list, "2026-01-14")).toEqual({ day: "2026-01-10", value: 76 });
    expect(weightOn([...list].reverse(), "2026-01-20")).toEqual({ day: "2026-01-16", value: 75 });
    expect(weightOn(list, "2026-01-09")).toBeNull();
  });
});
