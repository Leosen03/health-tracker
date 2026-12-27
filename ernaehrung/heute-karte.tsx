"use client";

import Link from "next/link";
import { useToday } from "../gewohnheiten/haken";
import styles from "./ernaehrung.module.css";
import card from "./heute-karte.module.css";
import { type Goals, compare, onDay, portion, sumDay } from "./protokoll";
import type { LogEntry } from "./protokoll-daten";
import { Total, format } from "./summe";

const PAGE = "/eintragen/ernaehrung";

/** Was heute schon gegessen und getrunken wurde. Fehlen Angaben, steht „mindestens“ davor. */
export function TodayFood({ entries, goals, first }: { entries: LogEntry[]; goals: Goals; first: string }) {
  const shown = onDay(entries, useToday(first));
  const totals = sumDay(shown.filter(({ water }) => !water).map(({ nutrients, amount }) => portion(nutrients, amount)));
  // In Zehnteln, so wie die Tabelle die Menge speichert. Das addiert sich ohne Rundungsfehler.
  const water = shown.filter(({ water }) => water).reduce((sum, { amount }) => sum + Math.round(amount * 10), 0) / 10;
  const { value, missing } = totals.kcal;
  const kcal = value ?? (missing ? null : 0);
  const goal = compare(kcal, goals.kcal);
  // Erst runden, dann vergleichen: „Noch 0 kcal“ hilft niemandem.
  const left = goal && Math.round(goal.left);
  return (
    <section className={card.card} aria-labelledby="gegessen">
      <h2 id="gegessen">Heute gegessen</h2>
      <div className={card.energy}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="45" />
          {goal && goal.share > 0 ? <circle cx="50" cy="50" r="45" pathLength="1" strokeDasharray={`${Math.min(goal.share, 1)} 1`} transform="rotate(-90 50 50)" /> : null}
        </svg>
        <p>
          {missing > 0 && kcal !== null && <small>mindestens</small>}
          <strong>{kcal === null ? "–" : format(kcal)}</strong>
          <small>{goals.kcal === null ? "kcal" : `von ${format(goals.kcal)} kcal`}</small>
        </p>
      </div>
      <p className={card.left}>
        {kcal === null ? "Deine Einträge haben keine Kalorienangabe." : left === null ? "Noch kein Kalorienziel." : left > 0 ? <>{missing > 0 ? "Höchstens noch " : "Noch "}<strong>{format(left)} kcal</strong> bis zu deinem Ziel</> : left === 0 ? "Genau dein Ziel" : <><strong>{format(-left)} kcal</strong> über deinem Ziel</>}
      </p>
      <div className={`${styles.totals} ${card.totals}`}>
        <Total look="protein" name="Eiweiß" unit="g" total={totals.protein} goal={goals.protein} />
        <Total look="carbs" name="Kohlenhydrate" unit="g" total={totals.carbohydrates} goal={goals.carbohydrates} />
        <Total look="fat" name="Fett" unit="g" total={totals.fat} goal={goals.fat} />
        <Total look="water" name="Wasser" unit="ml" total={{ value: water, missing: 0 }} goal={goals.water} />
      </div>
      <Link className={card.go} href={PAGE}>Essen eintragen</Link>
      {goals.kcal === null && <Link className={card.quiet} href={`${PAGE}/ziele`}>Ziele festlegen</Link>}
    </section>
  );
}
