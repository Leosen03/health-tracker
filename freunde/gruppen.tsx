import Link from "next/link";
import { groupMetrics, type GroupMetric } from "../freigaben/messwerte";
import { List, Row } from "../ui/bausteine";
import type { Group, Invitation } from "./daten";
import styles from "./freunde.module.css";
import { GroupCircles } from "./kreise";

/** Die Messwerte einer Gruppe, mit dem, was die anderen davon sehen. */
export const MetricList = ({ label, metrics }: { label: string; metrics: GroupMetric[] }) => (
  <List label={label}>
    {metrics.map((metric) => {
      const { name, shows, icon, color } = groupMetrics[metric];
      return <Row key={metric} name={name} detail={shows} badge={{ icon, color }} />;
    })}
  </List>
);

/** Einladungen, die auf eine Antwort warten. */
export const GroupList = ({ label, invitations }: { label: string; invitations: Invitation[] }) => (
  <List label={label}>
    {invitations.map(({ id, name, by }) => <Row key={id} name={name} detail={by ? `${by} lädt dich ein` : "Du bist eingeladen"} badge={{ icon: "circles", color: "#b25e00" }} href={`/wir/einladung/${id}`} />)}
  </List>
);

const everyone = ({ members, invited }: Group) => [
  members.length > 1 ? members.map(({ username }) => username).join(", ") : "Noch niemand außer dir",
  invited.length > 0 && `${invited.length}\u00a0eingeladen`,
].filter(Boolean).join(" · ");

/** Eine Karte je Gruppe mit ihrem Zeichen, darunter der Weg zu einer neuen. */
export const GroupCards = ({ groups }: { groups: Group[] }) => (
  <div className={styles.stack}>
    {groups.length > 0 && (
      <ul role="list" className={styles.groups} aria-label="Gruppen">
        {groups.map((group) => (
          <li key={group.id}>
            <Link className={styles.group} href={`/wir/gruppe/${group.id}`}>
              <GroupCircles people={[...group.members, ...group.invited.map((person) => ({ ...person, open: true }))]} metrics={group.metrics} />
              <span className={styles.name}>{group.name}<span className={styles.detail}>{everyone(group)}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    )}
    <List><Row name="Gruppe erstellen" detail="Mit bis zu drei Freunden Werte vergleichen" badge={{ icon: "add", color: "#1b7d92" }} href="/wir/gruppe/neu" /></List>
  </div>
);
