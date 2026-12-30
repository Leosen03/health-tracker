"use client";

import { type ReactNode, useId, useRef, useState } from "react";
import { Notice } from "../ui/bausteine";
import { Sheet } from "../ui/blatt";
import { Icon, type IconName } from "../ui/symbole";
import { Entries } from "./eintraege";
import styles from "./ernaehrung.module.css";
import { mealGoal } from "./kalorientracker";
import { MEALS, type Meal } from "./mahlzeit";
import { portion, sumDay } from "./protokoll";
import type { LogEntry } from "./protokoll-daten";
import { Ring } from "./ring";
import { Figure, read } from "./summe";

const icons: Record<Meal, IconName> = { breakfast: "cup", lunch: "bowl", dinner: "moon", snack: "apple" };

/** Eine Mahlzeit: aufgeklappt ihre Einträge, das Plus öffnet das Blatt zum Eintragen mit `children`. */
export function MealCard({ meal, entries, goal, children }: { meal: Meal; entries: LogEntry[]; goal: number | null; children: ReactNode }) {
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState<string>();
  const [count, setCount] = useState(entries.length);
  // Kommt etwas dazu, klappt die Karte auf. So sieht man beim Schließen des Blatts, wo es gelandet ist.
  if (count !== entries.length) {
    setCount(entries.length);
    if (entries.length > count) {
      setOpen(true);
      setGone(undefined);
    }
  }
  const { name } = MEALS[meal];
  const reading = read(sumDay(entries.map(({ nutrients, amount }) => portion(nutrients, amount))).kcal, mealGoal(goal, meal), "kcal");
  return (
    <div className={styles.meal}>
      <div className={styles.mealHead}>
        <h3>
          <button ref={toggle} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            <Ring share={reading.share} width={9}><Icon name={icons[meal]} /></Ring>
            <span>
              <span className={styles.mealName}>{name}</span>
              <span className={styles.mealDetail}>{!entries.length && goal === null ? "Noch nichts eingetragen" : <Figure reading={reading} />}</span>
            </span>
          </button>
        </h3>
        <Sheet round late icon="add" label={`${name}: etwas eintragen`} title={name}>{children}</Sheet>
      </div>
      <div id={id} hidden={!open} className={styles.mealBody}>
        {gone && <Notice tone="good">{gone}</Notice>}
        {entries.length === 0 ? <p className={styles.hint}>Noch nichts eingetragen.</p> : (
          <Entries label={name} entries={entries} onDeleted={(what) => {
            setGone(`„${what}“ gelöscht.`);
            // Der Eintrag verschwindet, der Fokus bleibt in der Nähe.
            toggle.current?.focus();
          }} />
        )}
      </div>
    </div>
  );
}
