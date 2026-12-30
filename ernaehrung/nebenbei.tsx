import Link from "next/link";
import type { DayValue } from "../heute/rechnen";
import { Icon, type IconName } from "../ui/symbole";
import styles from "./ernaehrung.module.css";
import { type Energy, kcalOn, weightOn } from "./kalorientracker";
import { Ring } from "./ring";
import { format } from "./summe";

const UNREADABLE = "Gerade nicht zu laden";

/** Etwas aus einem anderen Bereich. Die Zeile führt dorthin, das Plus auch, denn eingetragen wird dort. `standalone` ist eine Seite außerhalb der App-Navigation. */
function Aside({ name, icon, detail, href, add, standalone }: { name: string; icon: IconName; detail: string; href: string; add: string; standalone?: boolean }) {
  const Anchor = standalone ? "a" : Link;
  return (
    <div className={styles.meal}>
      <div className={styles.mealHead}>
        <h3><Anchor href={href}><Ring share={null} width={9}><Icon name={icon} /></Ring><span><span className={styles.mealName}>{name}</span><span className={styles.mealDetail}>{detail}</span></span></Anchor></h3>
        <Anchor className={styles.plus} href={href} aria-label={add}><Icon name="add" /></Anchor>
      </div>
    </div>
  );
}

/** Das letzte Gewicht bis zu diesem Tag. Ist es älter, steht das Datum dabei. */
export function Weight({ weights, day }: { weights: DayValue[] | null; day: string }) {
  const last = weights && weightOn(weights, day);
  const from = last && last.day !== day && new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: last.day.slice(0, 4) === day.slice(0, 4) ? undefined : "numeric", timeZone: "UTC" }).format(new Date(`${last.day}T12:00:00Z`));
  const detail = !weights ? UNREADABLE : !last ? "Noch keine Angabe" : `${last.value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg${from ? ` am ${from}` : ""}`;
  return <Aside name="Gewicht" icon="scale" detail={detail} href="/trends/gewicht" add="Gewicht eintragen" standalone />;
}

/** Geschätzte Kalorien der Trainings an diesem Tag. Sie ändern das Tagesziel nicht. */
export function Activity({ burned, day }: { burned: Energy[] | null; day: string }) {
  const { value, missing, count } = kcalOn(burned ?? [], day);
  const detail = !burned ? UNREADABLE : !count ? "Noch kein Training" : value === null ? "Kalorien: keine Angabe" : `${missing ? "mindestens" : "etwa"} ${format(value)} kcal`;
  return <Aside name="Sportliche Aktivität" icon="run" detail={detail} href="/eintragen/training" add="Aktivität eintragen" />;
}
