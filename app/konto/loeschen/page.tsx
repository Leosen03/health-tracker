import type { Metadata } from "next";
import { DeleteForm } from "../../../konto/daten-loeschen";
import { isConsentRequired } from "../../../konto/einwilligung";
import { DeletedData, KeptOutside } from "../../../konto/loeschliste";
import { requirePerson } from "../../../konto/sitzung";
import { Card, List, Page, Row, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Daten löschen – Health Tracker" };

export default async function DeletePage() {
  const { email } = await requirePerson({ withoutConsent: true });
  return (
    <Page title="Daten löschen" intro={<>Das löscht alles, was hier zum Konto {email} gespeichert ist. Es lässt sich nicht rückgängig machen.</>} back={{ href: "/konto", name: "Konto" }}>
      <Section title="Das wird gelöscht" footnote={isConsentRequired() ? "Nutzt du die App danach weiter, fragt sie neu nach deiner Einwilligung." : undefined}>
        <Card><DeletedData /></Card>
      </Section>
      <Section title="Das bleibt">
        <Card><KeptOutside><li>dein Konto, du kannst neu anfangen</li></KeptOutside></Card>
      </Section>
      <Section title="Vorher sichern">
        <List><Row name="Daten herunterladen" detail="Falls du sie behalten willst" badge={{ icon: "down", color: "#1a7f44" }} href="/konto/export" standalone /></List>
      </Section>
      <Section title="Löschen"><DeleteForm /></Section>
      <Section title="Ganz aufhören">
        <List><Row name="Konto löschen" detail="Alle Daten und die Anmeldung" badge={{ icon: "close", color: "#b3001b" }} href="/konto/entfernen" /></List>
      </Section>
    </Page>
  );
}
