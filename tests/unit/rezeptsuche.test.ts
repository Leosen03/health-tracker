import { describe, expect, test } from "vitest";
import type { Nutrients } from "../../ernaehrung/naehrwerte";
import type { Recipe } from "../../ernaehrung/rezept";
import { type Filter, findRecipes, shelves } from "../../ernaehrung/rezeptsuche";

// Erfundene Rezepte.
const none: Nutrients = { kcal: null, fat: null, saturatedFat: null, carbohydrates: null, sugars: null, fiber: null, protein: null, salt: null };
const recipe = (name: string, kcal: number | null, facts: Partial<Recipe> = {}): Recipe => ({
  id: name, name, portions: 1, meal: null, minutes: null, vegetarian: null, photo: null, ingredients: [{ id: name, name: "Zutat", amount: 100, unit: "g", nutrients: { ...none, kcal } }], ...facts,
});
const spice = { id: "z", name: "Zimt", amount: 2, unit: "g", nutrients: none } as const;
const porridge = recipe("Porridge mit Äpfeln", 400, { meal: "breakfast", minutes: 10, vegetarian: true });
const wrap = recipe("Hähnchen-Wrap", 700, { meal: "lunch", minutes: 25, vegetarian: false });
const soup = recipe("Suppe", 300, { meal: "dinner" });
const old = recipe("Altes Rezept", null);
const all = [porridge, wrap, soup, old];

const find = (query: string, ...filters: Filter[]) => {
  const { found, unknown } = findRecipes(all, query, filters);
  return [found.map(({ name }) => name), unknown];
};

describe("findRecipes", () => {
  test("ohne Suche und Filter sind alle da, auch die ohne Angaben", () => {
    expect(find("  ")).toEqual([all.map(({ name }) => name), 0]);
  });

  test.each([["apfel", "Porridge mit Äpfeln"], ["ÄPFEL porr", "Porridge mit Äpfeln"], ["wrap hähn", "Hähnchen-Wrap"], ["altes", "Altes Rezept"]])("„%s“ findet %s", (query, name) => {
    expect(find(query)).toEqual([[name], 0]);
  });

  test("findet jedes Wort, sonst nichts", () => {
    expect(find("porridge suppe")).toEqual([[], 0]);
    expect(find("%")).toEqual([[], 0]);
  });

  test("Filter zeigen nur, was sicher passt, und zählen, wo eine Angabe fehlt", () => {
    expect(find("", "vegetarian")).toEqual([["Porridge mit Äpfeln"], 2]);
    expect(find("", "quick")).toEqual([["Porridge mit Äpfeln"], 2]);
    expect(find("", "light")).toEqual([["Porridge mit Äpfeln", "Suppe"], 1]);
    expect(find("suppe", "light", "quick")).toEqual([[], 1]);
    expect(find("wrap", "vegetarian")).toEqual([[], 0]);
  });

  test("eine Untergrenze reicht nur fürs Nein: „mindestens 700 kcal“ ist nie unter 500, „mindestens 400 kcal“ vielleicht", () => {
    const least = (from: Recipe) => findRecipes([{ ...from, ingredients: [...from.ingredients, spice] }], "", ["light"]);
    expect(least(wrap)).toEqual({ found: [], unknown: 0 });
    expect(least(porridge)).toEqual({ found: [], unknown: 1 });
  });

  test("Grenzen: 500 kcal und 21 Minuten sind drüber, 20 Minuten nicht, gerechnet je Portion", () => {
    const names = (item: Recipe, filter: Filter) => findRecipes([item], "", [filter]).found.length;
    expect(names(recipe("A", 499), "light")).toBe(1);
    expect(names(recipe("A", 499.6), "light")).toBe(0); // Auf der Karte steht 500.
    expect(names({ ...recipe("A", 900), portions: 2 }, "light")).toBe(1);
    expect(names(recipe("A", 1, { minutes: 20 }), "quick")).toBe(1);
    expect(names(recipe("A", 1, { minutes: 21 }), "quick")).toBe(0);
  });
});

test("shelves: Reihen in fester Reihenfolge, leere fehlen, ohne Mahlzeit steht am Ende", () => {
  const rows = (recipes: Recipe[]) => shelves(recipes).map(({ name, recipes }) => [name, recipes.map((item) => item.name)]);
  expect(rows([old, soup, porridge, wrap])).toEqual([["Frühstück", ["Porridge mit Äpfeln"]], ["Mittag- und Abendessen", ["Suppe", "Hähnchen-Wrap"]], ["Ohne Mahlzeit", ["Altes Rezept"]]]);
  expect(rows([recipe("Riegel", 100, { meal: "snack" })])).toEqual([["Snacks", ["Riegel"]]]);
  expect(rows([])).toEqual([]);
});
