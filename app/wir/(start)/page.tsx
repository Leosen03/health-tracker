import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { ChallengeRows } from "../../../challenges/ansicht";
import { getChallenges } from "../../../challenges/daten";
import { localDay } from "../../../diagramme/zeitraum";
import { RefreshWhenRemembered } from "../../../freigaben/auffrischen";
import { getCircle } from "../../../freunde/daten";
import { FirstFriend } from "../../../freunde/erste-zusage";
import { GroupCards, GroupList } from "../../../freunde/gruppen";
import { NEEDS_NAME, Overview } from "../../../freunde/uebersicht";
import { TIME_ZONE } from "../../../herz/uebersicht";
import { requirePerson } from "../../../konto/sitzung";
import { SharedPreview } from "../../../teilen/ansicht";
import { getShared } from "../../../teilen/daten";
import { List, Page, Row, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Wir – Health Tracker" };

export default async function UsPage() {
  await requirePerson();
  const [circle, challenges, shared] = await Promise.all([getCircle(), getChallenges(), getShared()]);
  const { profile, friends, incoming, groups, invitations } = circle;
  // Bis es Freunde oder Gruppen gibt, steht hier gleich die Suche.
  const alone = friends.length + groups.length + invitations.length === 0;
  return (
    <Page tab="/wir" intro={!alone ? undefined : profile ? "Vergleich dich mit Freunden in kleinen Gruppen. Was ihr teilt, legt ihr für jede Gruppe fest." : `Vergleich dich mit Freunden in kleinen Gruppen. ${NEEDS_NAME}`}>
      <RefreshWhenRemembered version={randomUUID()} />
      <FirstFriend alone={alone} name={friends[0]?.username} />
      {alone ? <Overview circle={circle} /> : (
        <>
          {invitations.length > 0 && <Section title="Einladungen"><GroupList label="Einladungen" invitations={invitations} /></Section>}
          <Section title="Gruppen"><GroupCards groups={groups} /></Section>
          {groups.length > 0 && <Section title="Challenges"><ChallengeRows challenges={challenges} today={localDay(new Date(), TIME_ZONE)} /></Section>}
          {groups.length > 0 && <Section title="Pläne und Rezepte"><SharedPreview shared={shared} /></Section>}
          <Section title="Freunde">
            <List><Row name={friends.length === 0 ? "Noch keine Freunde" : friends.length === 1 ? "1 Freund" : `${friends.length} Freunde`} detail="Suchen und Anfragen beantworten" tag={incoming.length === 0 ? undefined : incoming.length === 1 ? "1 Anfrage" : `${incoming.length} Anfragen`} badge={{ icon: "people", color: "#5856d6" }} href="/wir/freunde" /></List>
          </Section>
        </>
      )}
    </Page>
  );
}
