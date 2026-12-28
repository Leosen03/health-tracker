import type { Metadata } from "next";
import { isConsentRequired } from "../../../konto/einwilligung";
import { DeleteForm } from "../../../konto/daten-loeschen";
import styles from "../../../konto/einstellungen.module.css";
import { requirePerson } from "../../../konto/sitzung";
import { Card, List, Page, Row, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Daten löschen – Health Tracker" };

export default async function DeletePage() {
  const { email } = await requirePerson({ withoutConsent: true });
  return (
    <Page title="Daten löschen" intro={<>Das löscht alles, was hier zum Konto {email} gespeichert ist. Es lässt sich nicht rückgängig machen.</>} back={{ href: "/konto", name: "Konto" }}>
      <Section title="Das wird gelöscht">
        <Card>
          <ul className={styles.points}>
            <li>alle Messwerte und Schlafphasen</li>
            <li>alle Einträge im Tagebuch und eigene Felder</li>
            <li>alle Gewohnheiten mit ihren Haken</li>
            <li>deine gespeicherten Trainings, eigenen Übungen und Trainingspläne und deine Trainingsziele</li>
            <li>deine eigenen Lebensmittel und Rezepte, die Einkaufsliste, alles Gegessene und Getrunkene und deine Ziele dafür</li>
            <li>alle Gewichtsmessungen, Umfänge und Fotos</li>
            <li>dein Profil mit Benutzernamen und Bild, deine Freundschaften und offenen Anfragen</li>
            <li>deine Mitgliedschaft in allen Gruppen, dort sieht niemand mehr etwas von dir</li>
            <li>alle Übertragungen</li>
            <li>deine gewählte Uhr und die Auswahl für „Heute“</li>
            <li>deine Erinnerung und die Geräte dafür</li>
            {isConsentRequired() && <li>deine Einladungscodes und deine Einwilligung, danach fragt die App neu danach</li>}
            <li>alle Schlüssel und Lesezugänge, danach kann nichts mehr senden und kein Programm mehr lesen</li>
          </ul>
        </Card>
      </Section>
      <Section title="Das bleibt">
        <Card>
          <ul className={styles.points}>
            <li>dein Konto</li>
            <li>die Werte in Apple Health und Garmin Connect</li>
            <li>die Sicherungen auf Leandros PC, bis sie dort gelöscht werden</li>
            <li>Kopien in Programmen, denen du einen Lesezugang gegeben hast</li>
          </ul>
        </Card>
      </Section>
      <Section title="Vorher sichern">
        <List><Row name="Daten herunterladen" detail="Falls du sie behalten willst" badge={{ icon: "down", color: "#1a7f44" }} href="/konto/export" standalone /></List>
      </Section>
      <Section title="Löschen"><DeleteForm /></Section>
    </Page>
  );
}
