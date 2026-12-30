import { describe, expect, test } from "vitest";
import { MEALS, type Meal, byMeal, isMeal, mealAt, mealOf, toInstantOf } from "../../ernaehrung/mahlzeit";

const BERLIN = "Europe/Berlin";
const entry = (occurredAt: string, meal: Meal | null = null, more = {}) => ({ id: `${occurredAt}${meal}`, occurredAt, timeZone: BERLIN, meal, water: false, ...more });

describe("Mahlzeit nach Uhrzeit", () => {
  test("Grenzen: Der Nachmittag gilt als Snack", () => {
    expect(["00:00", "10:59", "11:00", "14:59", "15:00", "17:59", "18:00", "23:59"].map((time) => mealAt(`2026-01-15T${time}`)))
      .toEqual(["breakfast", "breakfast", "lunch", "lunch", "snack", "snack", "dinner", "dinner"]);
  });

  test("eine gespeicherte Mahlzeit gilt, auch wenn die Uhrzeit nicht passt, sonst entscheidet die Uhrzeit am Ort des Eintrags", () => {
    expect(mealOf(entry("2026-01-15T07:00:00Z", "dinner"))).toBe("dinner");
    expect(mealOf(entry("2026-01-15T07:00:00Z"))).toBe("breakfast");
    // 13 Uhr in Berlin ist in New York noch morgens.
    expect(mealOf(entry("2026-01-15T12:00:00Z"))).toBe("lunch");
    expect(mealOf(entry("2026-01-15T12:00:00Z", null, { timeZone: "America/New_York" }))).toBe("breakfast");
    // Im Sommer liegt dieselbe Zeit in UTC eine Stunde später am Tag.
    expect([mealOf(entry("2026-01-15T09:30:00Z")), mealOf(entry("2026-07-15T09:30:00Z"))]).toEqual(["breakfast", "lunch"]);
  });

  test("jeder Eintrag steht in genau einer Mahlzeit, Wasser in keiner", () => {
    const hours = Array.from({ length: 24 }, (_, hour) => `2026-01-15T${String(hour).padStart(2, "0")}:30:00Z`);
    const entries = [...hours.map((at) => entry(at)), ...hours.flatMap((at) => (Object.keys(MEALS) as Meal[]).map((meal) => entry(at, meal)))];
    const parts = byMeal([...entries, entry("2026-01-15T08:00:00Z", null, { water: true, id: "wasser" })]);
    expect(Object.keys(parts)).toEqual(["breakfast", "lunch", "dinner", "snack"]);
    expect(Object.values(parts).flat().map(({ id }) => id).sort()).toEqual(entries.map(({ id }) => id).sort());
  });
});

test("nur die vier Werte sind eine Mahlzeit", () => {
  for (const meal of ["breakfast", "lunch", "dinner", "snack"]) expect(isMeal(meal)).toBe(true);
  for (const wrong of ["", "Frühstück", "toString", "SNACK", null, undefined, 1, ["snack"], {}]) expect(isMeal(wrong)).toBe(false);
});

describe("Uhrzeit für einen Eintrag", () => {
  test("passt die Mahlzeit zu jetzt, gilt jetzt, sonst ihre feste Uhrzeit", () => {
    expect(toInstantOf("dinner", "2026-01-15", BERLIN, new Date("2026-01-15T18:20:00Z"))).toBe("2026-01-15T18:20:00.000Z");
    expect(toInstantOf("breakfast", "2026-01-15", BERLIN, new Date("2026-01-15T18:20:00Z"))).toBe("2026-01-15T07:00:00.000Z");
    expect(toInstantOf("lunch", "2026-07-14", BERLIN, new Date("2026-07-15T10:20:00Z"))).toBe("2026-07-14T10:30:00.000Z");
  });

  test("ein Snack passt heute zu jeder Uhrzeit, für einen früheren Tag gilt die feste", () => {
    expect(toInstantOf("snack", "2026-01-15", BERLIN, new Date("2026-01-15T20:20:00Z"))).toBe("2026-01-15T20:20:00.000Z");
    expect(toInstantOf("snack", "2026-01-14", BERLIN, new Date("2026-01-15T20:20:00Z"))).toBe("2026-01-14T15:00:00.000Z");
  });

  test("jede feste Uhrzeit liegt am richtigen Tag und in ihrer eigenen Mahlzeit, auch am Tag der Zeitumstellung", () => {
    for (const day of ["2026-03-29", "2026-10-25"]) for (const meal of Object.keys(MEALS) as Meal[]) {
      const occurredAt = toInstantOf(meal, day, BERLIN, new Date("2026-11-01T10:00:00Z"));
      expect(occurredAt.slice(0, 10)).toBe(day);
      expect(mealOf(entry(occurredAt))).toBe(meal);
    }
  });
});
