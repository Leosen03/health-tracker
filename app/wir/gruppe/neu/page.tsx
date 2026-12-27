import type { Metadata } from "next";
import { getCircle } from "../../../../freunde/daten";
import { GroupForm } from "../../../../freunde/gruppe-neu";
import { requirePerson } from "../../../../konto/sitzung";
import { ButtonLink, Empty, Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Gruppe erstellen – Health Tracker" };

export default async function NewGroupPage() {
  await requirePerson();
  const { profile } = await getCircle();
  return (
    <Page title="Gruppe erstellen" back={{ href: "/wir", name: "Wir" }} intro="Bis zu vier Personen vergleichen ihre Werte. Einladen kannst du danach.">
      {profile ? <GroupForm /> : <Empty icon="person" title="Zuerst ein Benutzername" action={<ButtonLink href="/wir/freunde">Namen wählen</ButtonLink>}>Unter diesem Namen sehen dich die anderen in der Gruppe.</Empty>}
    </Page>
  );
}
