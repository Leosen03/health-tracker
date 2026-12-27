import { Avatar } from "../freunde/bild";
import type { Member } from "../freunde/daten";
import { Card } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { type MemberValues, cardsOf } from "./gruppenvergleich";
import { type GroupMetric, groupMetrics } from "./messwerte";
import styles from "./vergleich.module.css";

/** Große Ziffern, kleine Einheit, wie auf „Heute“. */
const Figure = ({ children }: { children: string }) => <>{children.split(/(\d[\d.,]*)/).map((part, index) => (index % 2 ? part : part && <small key={index}>{part}</small>))}</>;

/** Eine Karte je Messwert, eine Zeile je Person. */
export const GroupCards = ({ metrics, members, values, me, today }: { metrics: GroupMetric[]; members: Member[]; values: MemberValues[]; me: string; today: string }) => (
  <div className={styles.stack}>
    {cardsOf(metrics, members, values, me, today).map(({ metric, rows }) => (
      <Card key={metric}>
        <h3 className={styles.name} data-metric={metric}><Icon name={groupMetrics[metric].icon} />{groupMetrics[metric].name}</h3>
        <ol role="list" className={styles.people} aria-label={groupMetrics[metric].name}>
          {rows.map(({ id, name, me: own, value, detail }) => (
            <li key={id} data-me={own || undefined}>
              <Avatar person={members.find((member) => member.id === id)!} />
              <span className={styles.who}>{name}</span>
              <span className={styles.result}>{/\d/.test(value) ? <span className={styles.figure}><Figure>{value}</Figure></span> : <span className={styles.missing}>{value}</span>}{detail && <span className={styles.days}>{detail}</span>}</span>
            </li>
          ))}
        </ol>
      </Card>
    ))}
  </div>
);
