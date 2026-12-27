import type { Metadata } from "next";
import { getHome } from "../../heute/startseite-daten";
import { HomeChoice } from "../../heute/startseite-wahl";
import { requirePerson } from "../../konto/sitzung";
import { ButtonLink, Empty, Page } from "../../ui/bausteine";

export const metadata: Metadata = { title: "Startseite anpassen – Health Tracker" };

export default async function CustomizePage() {
  await requirePerson();
  const stored = await getHome();
  return (
    <Page title="Startseite anpassen" intro="Such dir aus, was auf „Heute“ steht. Das gilt auf allen deinen Geräten." back={{ href: "/", name: "Heute" }}>
      {/* Ohne die gespeicherte Auswahl überschriebe der erste Tipp sie mit der üblichen. */}
      {stored
        ? <HomeChoice {...stored} />
        : <Empty icon="offline" title="Gerade nicht zu laden" action={<ButtonLink href="/">Zurück zu „Heute“</ButtonLink>}>Deine Auswahl ist noch da. Versuch es gleich noch einmal.</Empty>}
    </Page>
  );
}
