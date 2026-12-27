import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { RefreshWhenRemembered } from "../../../../freigaben/auffrischen";
import { getCircle } from "../../../../freunde/daten";
import { GroupPeople } from "../../../../freunde/gruppe";
import { MetricList } from "../../../../freunde/gruppen";
import { RefreshOnReturn } from "../../../../heute/aktualisieren";
import { requirePerson } from "../../../../konto/sitzung";
import { ButtonLink, Empty, Page, Section } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Gruppe – Health Tracker" };

const back = { href: "/wir", name: "Wir" };

export default async function GroupPage({ params }: PageProps<"/wir/gruppe/[id]">) {
  await requirePerson();
  const [{ id }, { profile, friends, groups }] = await Promise.all([params, getCircle()]);
  const group = groups.find((one) => one.id === id);
  // Für beide Fälle dieselbe Seite: Ob es die Gruppe gibt, geht Außenstehende nichts an.
  if (!group || !profile) {
    return <Page title="Gruppe" back={back}><RefreshOnReturn /><Empty icon="circles" title="Du bist nicht in dieser Gruppe" action={<ButtonLink href="/wir">Zu „Wir“</ButtonLink>}>Vielleicht gibt es sie nicht mehr, oder du bist nicht mehr dabei.</Empty></Page>;
  }
  return (
    <Page title={group.name} back={back}>
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      <Section title="Das teilt ihr" footnote="Jedes Mitglied teilt genau diese Werte, auch später Dazugekommene sehen sie. Für andere Messwerte erstellst du eine neue Gruppe.">
        <MetricList label="Geteilte Messwerte" metrics={group.metrics} />
      </Section>
      <GroupPeople group={group} friends={friends} me={profile.id} />
    </Page>
  );
}
