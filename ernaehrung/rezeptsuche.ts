import type { Meal } from "./mahlzeit";
import { type Recipe, perPortion } from "./rezept";
import { fold, words } from "./suchen";

export type Filter = "vegetarian" | "light" | "quick";
/** `fits` ist null, wenn die Angabe fehlt und sich deshalb nichts sagen lässt. */
export const FILTERS: Record<Filter, { name: string; fits: (recipe: Recipe) => boolean | null }> = {
  vegetarian: { name: "Vegetarisch", fits: ({ vegetarian }) => vegetarian },
  light: {
    name: "Unter 500 kcal", fits: (recipe) => {
      const { value, missing } = perPortion(recipe).kcal;
      // Gerundet wie angezeigt. Eine Untergrenze ab 500 reicht fürs Nein, darunter bleibt es offen.
      if (value !== null && Math.round(value) >= 500) return false;
      return missing ? null : true;
    },
  },
  quick: { name: "Bis 20 Minuten", fits: ({ minutes }) => (minutes === null ? null : minutes <= 20) },
};
export const filterKeys = Object.keys(FILTERS) as Filter[];

/** Rezepte, deren Name jedes Suchwort enthält und die zu allen Filtern passen. `unknown` zählt die, bei denen nur eine Angabe fehlt. */
export function findRecipes(recipes: Recipe[], query: string, filters: Filter[]) {
  const wanted = words(query);
  const found: Recipe[] = [];
  let unknown = 0;
  for (const recipe of recipes) {
    const name = fold(recipe.name);
    if ((query.trim() && !wanted.length) || !wanted.every((word) => name.includes(word))) continue;
    const answers = filters.map((filter) => FILTERS[filter].fits(recipe));
    if (answers.includes(false)) continue;
    if (answers.includes(null)) unknown++;
    else found.push(recipe);
  }
  return { found, unknown };
}

const ROWS: { name: string; meals: (Meal | null)[] }[] = [
  { name: "Frühstück", meals: ["breakfast"] },
  { name: "Mittag- und Abendessen", meals: ["lunch", "dinner"] },
  { name: "Snacks", meals: ["snack"] },
  { name: "Ohne Mahlzeit", meals: [null] },
];

/** Eine Reihe je Mahlzeit, ohne leere. Jedes Rezept steht in genau einer. */
export const shelves = (recipes: Recipe[]) =>
  ROWS.map(({ name, meals }) => ({ name, recipes: recipes.filter(({ meal }) => meals.includes(meal)) })).filter((row) => row.recipes.length > 0);
