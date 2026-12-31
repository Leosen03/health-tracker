import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { ChallengeRows } from "../../../../challenges/ansicht";
import { getChallenges } from "../../../../challenges/daten";
import { localDay } from "../../../../diagramme/zeitraum";
import { RefreshWhenRemembered } from "../../../../freigaben/auffrischen";
import { GroupCards } from "../../../../freigaben/gruppen-karten";
import { getGroupValues } from "../../../../freigaben/gruppenwerte";
import { getCircle } from "../../../../freunde/daten";
import { GroupPeople } from "../../../../freunde/gruppe";
import { MetricList } from "../../../../freunde/gruppen";
import { RefreshOnReturn } from "../../../../heute/aktualisieren";
import { TIME_ZONE } from "../../../../herz/uebersicht";
import { requirePerson } from "../../../../konto/sitzung";
import { isId } from "../../../../tagebuch/eintrag";
import { SharedPreview } from "../../../../teilen/ansicht";
import { getShared } from "../../../../teilen/daten";
import { ButtonLink, Empty, Page, Section } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Gruppe – Health Tracker" };

const back = { href: "/wir", name: "Wir" };

export default async function GroupPage({ params }: PageProps<"/wir/gruppe/[id]">) {
  await requirePerson();
  const { id } = await params;
  const [{ profile, friends, groups }, values, challenges, shared] = await Promise.all([getCircle(), isId(id) ? getGroupValues(id) : null, getChallenges(), getShared()]);
  const today = localDay(new Date(), TIME_ZONE);
  const group = groups.find((one) => one.id === id);
  // Für beide Fälle dieselbe Seite: Ob es die Gruppe gibt, geht Außenstehende nichts an.
  if (!group || !profile || !values) {
    return <Page title="Gruppe" back={back}><RefreshOnReturn /><Empty icon="circles" title="Du bist nicht in dieser Gruppe" action={<ButtonLink href="/wir">Zu „Wir“</ButtonLink>}>Vielleicht gibt es sie nicht mehr, oder du bist nicht mehr dabei.</Empty></Page>;
  }
  return (
    <Page title={group.name} back={back}>
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      {values === "unreachable" ? (
        <Section title="Vergleich"><Empty icon="swap" title="Der Vergleich ist gerade nicht erreichbar">Versuch es später noch einmal. Alles andere in dieser Gruppe geht weiter.</Empty></Section>
      ) : group.members.length > 1 ? (
        <Section title="Vergleich" footnote="Schnitte gelten für die letzten 30 Tage, jede Person hat ihren eigenen. Körper sind verschieden: Ein höherer oder niedrigerer Wert ist deshalb nicht besser oder schlechter.">
          <GroupCards metrics={group.metrics} members={group.members} values={values} me={profile.id} today={today} />
        </Section>
      ) : (
        <Section title="Vergleich"><Empty icon="swap" title="Noch niemand zum Vergleichen">Sobald jemand deine Einladung annimmt, stehen eure Werte hier nebeneinander.</Empty></Section>
      )}
      <Section title="Challenges"><ChallengeRows challenges={challenges === "unreachable" ? challenges : challenges.filter((one) => one.group === id)} today={today} group={id} /></Section>
      <Section title="Pläne und Rezepte"><SharedPreview shared={shared} group={id} /></Section>
      <GroupPeople group={group} friends={friends} me={profile.id}>
        <Section title="Das teilt ihr" footnote="Jedes Mitglied teilt genau diese Werte, auch später Dazugekommene sehen sie. Für andere Messwerte erstellst du eine neue Gruppe.">
          <MetricList label="Geteilte Messwerte" metrics={group.metrics} />
        </Section>
      </GroupPeople>
    </Page>
  );
}
