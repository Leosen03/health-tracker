import Link from "next/link";
import styles from "./ernaehrung.module.css";
import { dayHref } from "./gemeinsam";
import { type Energy, kcalOn, weekOf } from "./kalorientracker";
import { compare } from "./protokoll";
import { Ring } from "./ring";
import { format } from "./summe";

const text = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("de-DE", { ...options, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/** Montag bis Sonntag, je Tag ein Ring für die Kalorien. Ein Tag ohne Einträge zeigt einen Strich, nie 0. */
export function Week({ day, today, eaten, goal }: { day: string; today: string; eaten: Energy[]; goal: number | null }) {
  return (
    <ul role="list" className={styles.week} aria-label="Woche">
      {weekOf(day).map((date) => {
        const { value, missing, count } = kcalOn(eaten, date);
        const content = (
          <>
            <span>{text(date, { weekday: "short" })}</span>
            <Ring share={compare(value, goal)?.share ?? null} width={9}><span>{Number(date.slice(8))}</span></Ring>
          </>
        );
        if (date > today) return <li key={date}><span className={styles.weekday}>{content}</span></li>;
        const words = !count ? "keine Einträge" : value === null ? "kcal: keine Angabe" : `${missing ? "mindestens " : ""}${format(value)} kcal`;
        return (
          <li key={date}>
            <Link className={styles.weekday} href={dayHref(date, today)} aria-current={date === day ? "date" : undefined} aria-label={`${text(date, { weekday: "long", day: "numeric", month: "long" })}: ${words}`}>
              {content}
              <span>{value === null ? "–" : `${format(value)}${missing ? "+" : ""}`}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
