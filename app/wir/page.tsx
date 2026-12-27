import type { Metadata } from "next";
import { getCircle } from "../../freunde/daten";
import { GroupList } from "../../freunde/gruppen";
import { requirePerson } from "../../konto/sitzung";
import { List, Page, Row, Section } from "../../ui/bausteine";
import { areas } from "../../ui/bereiche";
import { ModuleRows } from "../../ui/modul";
import { SharedCircles } from "../../ui/zwei-kreise";

export const metadata: Metadata = { title: "Wir – Health Tracker" };

export default async function UsPage() {
  await requirePerson();
  const { groups, invitations } = await getCircle();
  return (
    <Page title="Wir" intro="Zwei Personen, getrennte Daten.">
      <SharedCircles />
      <Section title="Gruppen"><GroupList groups={groups} invitations={invitations} /></Section>
      <Section title="Freunde"><List><Row name="Freunde" detail="Suchen und Anfragen beantworten" badge={{ icon: "person", color: "#5856d6" }} href="/wir/freunde" /></List></Section>
      <Section title="Zu zweit"><ModuleRows area={areas.find(({ href }) => href === "/wir")!} /></Section>
    </Page>
  );
}
