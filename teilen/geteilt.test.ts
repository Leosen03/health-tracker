import { describe, expect, test } from "vitest";
import { type Shared, isFresh, lookOf, nameIn, readable, recipeOf } from "./geteilt";

// Erfundene Pläne und Rezepte.
const base = { id: "1", group: "g", group_name: "Lauftreff", name: "Push", shared_at: "2026-01-10T10:00:00Z", by: { id: "p", username: "mira", picture: null, me: false }, copy: "c", taken: false, may_delete: false };
const item = (exercise: string) => ({ exercise, sets: 3, from: 8, to: 12, rest: 90 });
const plan = (...keys: string[]): Shared => ({ ...base, kind: "plan", content: { days: [{ name: "Tag A", items: keys.map(item) }], names: {} } });
const row = (values: object) => ({ name: "Linsen", unit: "g" as const, amount: 200, kcal: 100, fat: 1, saturated_fat: null, carbohydrates: 10, sugars: null, fiber: null, protein: 9, salt: null, ...values });
const recipe = (...items: ReturnType<typeof row>[]): Shared => ({ ...base, kind: "recipe", content: { portions: 2, meal: "dinner", minutes: 45, vegetarian: true, items } });

describe("geteilter Plan", () => {
  test("zeigt die Zahl der Trainings und was gefordert wird", () => {
    const look = lookOf(plan("bankdruecken"));
    expect(look).toMatchObject({ name: "Push", detail: "1 Training", art: { load: { chest: 1 } } });
  });
  test("unbekannte Übungen fallen weg, ein leerer Plan ganz", () => {
    const [found] = readable([plan("bankdruecken", "gibt-es-nicht")]);
    expect(found!.kind === "plan" && found!.content.days[0]!.items.map(({ exercise }) => exercise)).toEqual(["bankdruecken"]);
    expect(readable([plan("gibt-es-nicht")])).toEqual([]);
  });
  test("eigene Übungen heißen wie bei der Person, die geteilt hat", () => {
    expect(nameIn({ "eigen-x": "Rampe" }, "eigen-x")).toBe("Rampe");
    expect(nameIn({}, "eigen-x")).toBe("Eigene Übung");
    expect(nameIn({}, "bankdruecken")).toBe("Bankdrücken");
  });
});

describe("geteiltes Rezept", () => {
  test("rechnet auf eine Portion", () => {
    expect(lookOf(recipe(row({}))).detail).toBe("100 kcal je Portion");
  });
  test("fehlt eine Angabe, ist es eine Untergrenze", () => {
    const look = lookOf(recipe(row({}), row({ kcal: null, fat: null })));
    expect(look.detail).toBe("mindestens 100 kcal je Portion");
    expect(lookOf(recipe(row({ kcal: null }))).detail).toBe("kcal: keine Angabe");
  });
  test("bringt Mahlzeit, Dauer und „Vegetarisch“ mit, aber nie ein Foto", () => {
    const shared = recipe(row({}));
    expect(shared.kind === "recipe" && recipeOf(shared)).toMatchObject({ name: "Push", portions: 2, meal: "dinner", minutes: 45, vegetarian: true, photo: null, ingredients: [{ name: "Linsen", amount: 200, nutrients: { protein: 9 } }] });
  });
});

test("neu ist nur Fremdes aus der letzten Woche, das man noch nicht hat", () => {
  const now = new Date("2026-01-12T10:00:00Z");
  expect(isFresh(base, now)).toBe(true);
  expect(isFresh({ ...base, taken: true }, now)).toBe(false);
  expect(isFresh({ ...base, by: { ...base.by, me: true } }, now)).toBe(false);
  expect(isFresh(base, new Date("2026-01-17T10:00:00Z"))).toBe(false);
});
