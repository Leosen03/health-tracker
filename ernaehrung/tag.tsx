"use client";

import Link from "next/link";
import { useId } from "react";
import { type DayValue, shiftDay } from "../heute/rechnen";
import { Icon } from "../ui/symbole";
import type { FoodRow } from "./eigene";
import { AddFood } from "./eintragen";
import styles from "./ernaehrung.module.css";
import { PAGE, dayHref, dayName, useAttempt, useDay } from "./gemeinsam";
import type { Energy } from "./kalorientracker";
import { type Meal, byMeal, mealKeys } from "./mahlzeit";
import { MealCard } from "./mahlzeiten";
import { Activity, Weight } from "./nebenbei";
import { type DayTotal, type Goals, onDay, portion, sumDay } from "./protokoll";
import type { LogEntry } from "./protokoll-daten";
import { Ring } from "./ring";
import { Bar, Figure, type Look, meter, read } from "./summe";
import { Water } from "./wasser";
import { Week } from "./woche";

/** Ein Nährwert mit Ring. Bei den Kalorien steht das Ziel schon im Balken darüber. */
function Nutrient({ name, look, unit, total, goal }: { name: string; look: Look; unit: string; total: DayTotal; goal: number | null }) {
  const reading = read(total, goal, unit);
  const energy = look === "energy";
  return (
    <div className={styles.nutrient} role="group" aria-label={name}>
      <div {...(energy ? {} : meter(name, reading))}><Ring share={reading.share} width={14} look={look} /></div>
      <div>
        <span>{name}</span>
        <p><Figure reading={energy ? { ...reading, goal: null } : reading} /></p>
      </div>
    </div>
  );
}

type Props = {
  entries: LogEntry[]; /** Kalorien der ganzen Woche. */ eaten: Energy[]; goals: Goals; weights: DayValue[] | null; burned: Energy[] | null;
  recent: LogEntry[]; foods: FoodRow[]; tag?: string; /** Diese Mahlzeit ist aufgeklappt, etwa nach dem Eintragen eines Rezepts. */ meal?: Meal; first: string;
};

/** Der Kalorientracker für einen Tag. `first` ist heute in Berlin, bis der Browser übernimmt. */
export function DayView({ entries, eaten, goals, weights, burned, recent, foods, tag, meal: opened, first }: Props) {
  const id = useId();
  const { today, day } = useDay(tag, first);
  const attempt = useAttempt(entries);
  const shown = onDay(entries, day);
  const totals = sumDay(shown.filter(({ water }) => !water).map(({ nutrients, amount }) => portion(nutrients, amount)));
  const energy = read(totals.kcal, goals.kcal, "kcal");
  const meals = byMeal(shown);
  const later = day < today;
  return (
    <section className={styles.day} aria-labelledby={id}>
      <div className={styles.weekCard}>
        <header className={styles.dayHead}>
          <Link href={dayHref(shiftDay(day, -1), today)} aria-label="Voriger Tag"><Icon name="back" /></Link>
          <h2 id={id}>{dayName(day, today)}</h2>
          {/* Am letzten Tag bleibt der Link stehen und führt zum selben Tag. Verschwände er, ginge der Tastatur die Stelle verloren. */}
          <Link href={later ? dayHref(shiftDay(day, 1), today) : PAGE} aria-label="Nächster Tag" aria-disabled={later ? undefined : true}><Icon name="next" /></Link>
        </header>
        <Week day={day} today={today} eaten={eaten} goal={goals.kcal} />
      </div>
      <hr className={styles.rule} />
      <div className={styles.eaten} role="group" aria-labelledby={`${id}e`} data-look="energy">
        <div>
          <span id={`${id}e`}>{day === today ? "Heute gegessen" : "Gegessen"}</span>
          <Link href={`${PAGE}/ziele`}>Ziele<span className={styles.srOnly}> festlegen</span></Link>
        </div>
        <p><Figure reading={energy} /></p>
        <Bar name="Kalorien" reading={energy} />
        {energy.note && <p className={styles.hint}>{energy.note}</p>}
        {goals.kcal === null && <p className={styles.hint}>Noch kein Kalorienziel. Ohne Ziel bleiben die Ringe leer.</p>}
      </div>
      <div className={styles.nutrients}>
        <Nutrient name="Kalorien" look="energy" unit="kcal" total={totals.kcal} goal={goals.kcal} />
        <Nutrient name="Kohlenhydrate" look="carbs" unit="g" total={totals.carbohydrates} goal={goals.carbohydrates} />
        <Nutrient name="Eiweiß" look="protein" unit="g" total={totals.protein} goal={goals.protein} />
        <Nutrient name="Fett" look="fat" unit="g" total={totals.fat} goal={goals.fat} />
      </div>
      <hr className={styles.rule} />
      {/* key: Meldungen und Aufgeklapptes vom vorigen Tag bleiben nicht stehen. Um Mitternacht bleibt er gleich, sonst schlösse sich ein offenes Blatt beim Tippen. */}
      <div key={`m${tag}`} className={styles.meals} role="group" aria-label="Mahlzeiten">
        {mealKeys.map((meal) => (
          <MealCard key={meal} meal={meal} entries={meals[meal]} goal={goals.kcal} opened={meal === opened}><AddFood meal={meal} recent={recent} foods={foods} tag={tag} first={first} attempt={attempt} /></MealCard>
        ))}
      </div>
      <div className={styles.meals} role="group" aria-label="Gewicht und Aktivität">
        <Weight weights={weights} day={day} />
        <Activity burned={burned} day={day} />
      </div>
      <hr className={styles.rule} />
      <Water key={`w${tag}`} day={day} entries={shown.filter(({ water }) => water)} goal={goals.water} />
    </section>
  );
}
