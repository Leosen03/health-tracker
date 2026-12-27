import type { Metadata } from "next";
import { getCircle } from "../../../freunde/daten";
import { NEEDS_NAME, Overview } from "../../../freunde/uebersicht";
import { RefreshOnReturn } from "../../../heute/aktualisieren";
import { requirePerson } from "../../../konto/sitzung";
import { Page } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Freunde – Health Tracker" };

export default async function FriendsPage() {
  await requirePerson();
  const circle = await getCircle();
  return (
    <Page title="Freunde" back={{ href: "/wir", name: "Wir" }} intro={circle.profile ? undefined : NEEDS_NAME}>
      <RefreshOnReturn />
      <Overview circle={circle} />
    </Page>
  );
}
