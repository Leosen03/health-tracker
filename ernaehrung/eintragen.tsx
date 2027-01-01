"use client";

import type { FoodRow } from "./eigene";
import styles from "./ernaehrung.module.css";
import { type Attempt, dayName, useDay } from "./gemeinsam";
import type { Meal } from "./mahlzeit";
import type { LogEntry, RecentRecipe } from "./protokoll-daten";
import type { Recipe } from "./rezept";
import { FoodSearch } from "./suche";

/** Wohin etwas eingetragen wird. Das Plus einer Mahlzeit gibt es an alles weiter, was darin aufgeht. */
export type Target = { meal: Meal; tag?: string; first: string; /** Liegt über den Blättern: Nach einem Netzfehler überlebt die Kennung auch das Schließen. */ attempt: Attempt };

/** Woraus man wählen kann, außer über die Suche. */
export type Choices = { recent: LogEntry[]; foods: FoodRow[]; recipes: Recipe[]; recentRecipes: RecentRecipe[] };

/** Inhalt des Blatts hinter dem Plus einer Mahlzeit: suchen, scannen, zuletzt Gegessenes, eigene Produkte und Rezepte. */
export function AddFood({ choices, ...target }: { choices: Choices } & Target) {
  const { today, day } = useDay(target.tag, target.first);
  const label = dayName(day, today);
  return (
    <div className={styles.addFood}>
      {day !== today && <p className={styles.hint}>Für {label === "Gestern" ? "gestern" : label}.</p>}
      <FoodSearch {...choices} {...target} />
    </div>
  );
}
