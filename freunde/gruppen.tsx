import { groupMetrics, type GroupMetric } from "../freigaben/messwerte";
import { List, Row } from "../ui/bausteine";
import type { Group, Invitation } from "./daten";

/** Die Messwerte einer Gruppe, mit dem, was die anderen davon sehen. */
export const MetricList = ({ label, metrics }: { label: string; metrics: GroupMetric[] }) => (
  <List label={label}>
    {metrics.map((metric) => {
      const { name, shows, icon, color } = groupMetrics[metric];
      return <Row key={metric} name={name} detail={shows} badge={{ icon, color }} />;
    })}
  </List>
);

const names = (members: { username: string }[]) => members.map(({ username }) => username).join(", ");

/** Einladungen stehen oben, sie warten auf eine Antwort. */
export const GroupList = ({ groups, invitations }: { groups: Group[]; invitations: Invitation[] }) => (
  <List label="Gruppen">
    {invitations.map(({ id, name, by }) => <Row key={id} name={name} detail={by ? `${by} lädt dich ein` : "Du bist eingeladen"} tag="Einladung" badge={{ icon: "circles", color: "#b25e00" }} href={`/wir/einladung/${id}`} />)}
    {groups.map(({ id, name, members }) => <Row key={id} name={name} detail={members.length > 1 ? names(members) : "Noch niemand außer dir"} badge={{ icon: "circles", color: "#5856d6" }} href={`/wir/gruppe/${id}`} />)}
    <Row name="Gruppe erstellen" detail="Mit bis zu drei Freunden Werte vergleichen" badge={{ icon: "add", color: "#1b7d92" }} href="/wir/gruppe/neu" />
  </List>
);
