import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { TIME_ZONE } from "../../../herz/uebersicht";
import { localDay } from "../../../diagramme/zeitraum";
import { type Format, formatValue } from "../../../diagramme/werte";
import { RefreshWhenRemembered } from "../../../freigaben/auffrischen";
import { getBothSides, getShares } from "../../../freigaben/daten";
import { type Shareable, shareable } from "../../../freigaben/messwerte";
import { DAYS, compare, period } from "../../../freigaben/vergleich";
import styles from "../../../freigaben/vergleich.module.css";
import { RefreshOnReturn } from "../../../heute/aktualisieren";
import { requirePerson } from "../../../konto/sitzung";
import { Actions, ButtonLink, Card, Empty, Page, Section } from "../../../ui/bausteine";
import { Icon, type IconName } from "../../../ui/symbole";

export const metadata: Metadata = { title: "Vergleich – Health Tracker" };

// Bei Schritten sagt die Überschrift schon, was gezählt wird.
const formats: Record<Shareable, Format> = { steps: { unit: "" }, sleep_minutes: "duration", resting_hr: { unit: "Schläge/min" }, hrv_sdnn: { unit: "ms" }, hrv_garmin: { unit: "ms" } };
const icons: Record<Shareable, IconName> = { steps: "steps", sleep_minutes: "moon", resting_hr: "heart", hrv_sdnn: "pulse", hrv_garmin: "pulse" };

/** Große Ziffern, kleine Einheit, wie auf „Heute“. */
const Figure = ({ children }: { children: string }) => <dd>{children.split(/(\d[\d.,]*)/).map((part, index) => (index % 2 ? part : part && <small key={index}>{part}</small>))}</dd>;

export default async function ComparePage() {
  await requirePerson();
  const { from, to } = period(localDay(new Date(), TIME_ZONE));
  const [shares, { mine, theirs }] = await Promise.all([getShares(), getBothSides(from, to)]);
  const rows = compare(shares, mine, theirs);
  const text = (metric: Shareable, value: number | null) => (value === null ? "keine Angabe" : formatValue(value, formats[metric]).trim());
  return (
    <Page title="Vergleich" back={{ href: "/wir", name: "Wir" }} intro="Dieselben Tage, zwei Personen. Zu sehen ist nur, was beide freigegeben haben.">
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      {rows.length === 0 ? (
        <Empty icon="swap" title="Noch nichts zu vergleichen">Sobald ihr beide denselben Messwert freigebt und Werte da sind, steht er hier.</Empty>
      ) : (
        <Section title={`Letzte ${DAYS} Tage`} footnote="Schnitt über die Tage, an denen beide einen Wert haben. Körper sind verschieden: Ein höherer oder niedrigerer Wert ist deshalb nicht besser oder schlechter.">
          <div className={styles.stack}>
            {rows.map(({ metric, days, mine, theirs }) => (
              <Card key={metric}>
                <h3 className={styles.name} data-metric={metric}><Icon name={icons[metric]} />{shareable[metric]}</h3>
                <dl className={styles.pair}>
                  <div><dt>Du</dt><Figure>{text(metric, mine)}</Figure></div>
                  <div><dt>Andere Person</dt><Figure>{text(metric, theirs)}</Figure></div>
                </dl>
                <p className={styles.days}>{days === 0 ? "Noch kein gemeinsamer Tag" : days === 1 ? "Ein gemeinsamer Tag" : `Aus ${days} gemeinsamen Tagen`}</p>
              </Card>
            ))}
          </div>
        </Section>
      )}
      <Actions><ButtonLink href="/konto/freigaben">Freigaben ändern</ButtonLink></Actions>
    </Page>
  );
}
