import type { Metadata } from "next";
import { DeleteAccountForm } from "../../../konto/konto-loeschen";
import { DeletedData, KeptOutside } from "../../../konto/loeschliste";
import { requirePerson } from "../../../konto/sitzung";
import { Card, List, Page, Row, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Konto löschen – Health Tracker" };

export default async function DeleteAccountPage() {
  const { email } = await requirePerson({ withoutConsent: true });
  return (
    <Page title="Konto löschen" intro={<>Das löscht das Konto {email} mit allem, was dazu gespeichert ist. Es lässt sich nicht rückgängig machen.</>} back={{ href: "/konto", name: "Konto" }}>
      <Section title="Das wird gelöscht" footnote="Andere Geräte zeigen danach keine Werte mehr und sind spätestens nach einer Stunde abgemeldet.">
        <Card><DeletedData><li>deine Anmeldung mit E-Mail-Adresse und Passwort</li></DeletedData></Card>
      </Section>
      <Section title="Das bleibt">
        <Card><KeptOutside><li>was andere Geräte selbst gespeichert haben, etwa ein angefangenes Training</li></KeptOutside></Card>
      </Section>
      <Section title="Vorher sichern">
        <List><Row name="Daten herunterladen" detail="Falls du sie behalten willst" badge={{ icon: "down", color: "#1a7f44" }} href="/konto/export" standalone /></List>
      </Section>
      <Section title="Löschen"><DeleteAccountForm email={email} /></Section>
    </Page>
  );
}
