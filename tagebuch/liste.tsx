import Link from "next/link";
import { Fragment } from "react";
import { dayName } from "../heute/texte";
import { Icon } from "../ui/symbole";
import type { Entry, Field } from "./eintrag";
import { Mark } from "./marke";
import styles from "./seite.module.css";
import { daysOf, describeDay, stateOf } from "./tag";

/** Wochentag und Datum, mit Jahr nur, wenn es ein anderes ist. */
export const longDay = (day: string, today: string) =>
  new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** Alle Tage außer dem heutigen, der neueste zuerst. */
export function DayList({ rows, fields, today }: { rows: Entry[]; fields: Field[]; today: string }) {
  const days = daysOf(rows).filter((day) => day !== today);
  if (days.length === 0) return <p className={styles.none}>Noch kein früherer Tag. Was du heute einträgst, steht ab morgen hier.</p>;
  return (
    <ul role="list" className={styles.list} aria-label="Letzte Einträge">
      {days.map((day) => {
        const state = stateOf(rows, day);
        const [mood, energy, stress] = [state.ratings.mood, state.ratings.energy, state.ratings.stress].map((steps) => steps.at(-1)?.value ?? null) as [number | null, number | null, number | null];
        const name = dayName(day, today) === "Gestern" ? "Gestern" : longDay(day, today);
        return (
          <li key={day} className={styles.entry}>
            <Mark mood={mood} energy={energy} stress={stress} />
            <div>
              <h3>{name}</h3>
              <p className={styles.facts}>{describeDay(state, fields).map((part, index) => <Fragment key={index}><span>{part}</span> </Fragment>)}</p>
              {state.note && <p className={styles.note}>{state.note}</p>}
            </div>
            <Link href={`/tagebuch?tag=${day}`} aria-label={`${name} ändern`}><Icon name="pen" /></Link>
          </li>
        );
      })}
    </ul>
  );
}
