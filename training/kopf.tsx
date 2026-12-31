import type { ReactNode } from "react";
import type { Period } from "../diagramme/zeitraum";
import { PeriodPicker } from "../diagramme/zeitraum-auswahl";
import { Notice } from "../ui/bausteine";
import { type Totals, spans } from "./summen";
import styles from "./uebersicht.module.css";
import { type Fact, Facts, Said, clock, spoken } from "./zahlen";

/** Zeitraum wählen, darunter groß die Zeit und klein der Rest. `note` sagt, wofür die Zahlen gelten. */
export function TotalsView({ period, today, totals, facts, note }: { period: Period; today: string; totals: Totals | null; facts: (totals: Totals) => Fact[]; note?: (totals: Totals) => string | undefined }) {
  const hint = totals && note?.(totals);
  return (
    <div className={styles.totals}>
      <PeriodPicker period={period} today={today} views={spans} />
      {!totals ? <Notice>Deine Summen lassen sich gerade nicht laden.</Notice> : (
        <section aria-label="Summen">
          <p className={styles.time}><Said said={`Trainingszeit: ${spoken(totals.seconds)}`}>{clock(totals.seconds)}</Said></p>
          <Facts facts={facts(totals)} />
          {hint && <p className={styles.note}>{hint}</p>}
        </section>
      )}
    </div>
  );
}

/** Überschrift mit einem Knopf daneben. */
export const Head = ({ id, title, children }: { id: string; title: string; children?: ReactNode }) => <div className={styles.head}><h2 id={id}>{title}</h2>{children}</div>;
