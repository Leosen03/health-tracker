import type { Metadata } from "next";
import { getCircle } from "../../../freunde/daten";
import { NEEDS_NAME, Overview } from "../../../freunde/uebersicht";
import { RefreshOnReturn } from "../../../heute/aktualisieren";
import { requirePerson } from "../../../konto/sitzung";
import { mayInvite } from "../../../konto/zugang";
import { List, Page, Row, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Freunde – Health Tracker" };

export default async function FriendsPage() {
  await requirePerson();
  const [circle, inviting] = await Promise.all([getCircle(), mayInvite()]);
  return (
    <Page title="Freunde" back={{ href: "/wir", name: "Wir" }} intro={circle.profile ? undefined : NEEDS_NAME}>
      <RefreshOnReturn />
      <Overview circle={circle} />
      {inviting && (
        <Section title="Noch nicht dabei?">
          <List><Row name="Jemanden einladen" detail="Einladungscode für ein neues Konto" badge={{ icon: "plus", color: "#5856d6" }} href="/konto/einladen" /></List>
        </Section>
      )}
    </Page>
  );
}
