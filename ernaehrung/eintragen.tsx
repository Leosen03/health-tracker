"use client";

import { Actions } from "../ui/bausteine";
import { Sheet } from "../ui/blatt";
import type { FoodRow } from "./eigene";
import styles from "./ernaehrung.module.css";
import { dayName, useDay } from "./gemeinsam";
import { OwnFoods } from "./liste";
import type { Meal } from "./mahlzeit";
import type { LogEntry } from "./protokoll-daten";
import { FoodSearch } from "./suche";

/** Wohin etwas eingetragen wird. Das Plus einer Mahlzeit gibt es an alles weiter, was darin aufgeht. */
export type Target = { meal: Meal; tag?: string; first: string };

/** Inhalt des Blatts hinter dem Plus einer Mahlzeit: suchen, scannen, zuletzt Gegessenes und eigene Produkte. */
export function AddFood({ recent, foods, ...target }: { recent: LogEntry[]; foods: FoodRow[] } & Target) {
  const { today, day } = useDay(target.tag, target.first);
  const label = dayName(day, today);
  return (
    <div className={styles.addFood}>
      {day !== today && <p className={styles.hint}>Für {label === "Gestern" ? "gestern" : label}.</p>}
      <FoodSearch recent={recent} {...target} />
      <Actions>
        <Sheet late label="Eigene Produkte" icon="fork" title="Eigene Produkte"><OwnFoods foods={foods} {...target} /></Sheet>
      </Actions>
    </div>
  );
}
