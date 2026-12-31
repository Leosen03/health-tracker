import type { Metadata } from "next";
import { headers } from "next/headers";
import { GarminSetting } from "../../garmin/einstellung";
import { getGarmin } from "../../garmin/verbindung";
import styles from "../../konto/einstellungen.module.css";
import { explain } from "../../konto/fehler";
import { Keys } from "../../konto/schluessel";
import { requirePerson } from "../../konto/sitzung";
import { getOverview } from "../../konto/uebersicht";
import { getWatch } from "../../konto/uhr";
import { WatchChoice } from "../../konto/uhr-auswahl";
import { mayInvite } from "../../konto/zugang";
import { SignOut } from "../../mitteilungen/abmelden";
import { getPublicKey, getReminder } from "../../mitteilungen/erinnerung";
import { ReminderSetting } from "../../mitteilungen/einstellung";
import { Card, List, Notice, Page, Row, Section } from "../../ui/bausteine";

export const metadata: Metadata = { title: "Konto – Health Tracker" };

export default async function AccountPage({ searchParams }: PageProps<"/konto">) {
  const { email } = await requirePerson();
  // Ohne Schlüssel für Mitteilungen gibt es keine Erinnerung.
  const publicKey = getPublicKey();
  const [{ keys, readKeys, transfers }, watch, reminder, inviting, garmin] = await Promise.all([getOverview(), getWatch(), publicKey ? getReminder() : undefined, mayInvite(), getGarmin().catch((error: unknown) => void explain("Garmin", error))]);
  const host = (await headers()).get("host");
  const downloadFailed = (await searchParams).download === "fehler";
  return (
    <Page title="Konto">
      <div className={styles.person}>
        <List>
          <Row name={email} detail="Angemeldet" badge={{ icon: "person", color: "#5856d6" }} />
          <Row name="Profil" detail="Benutzername und Bild" badge={{ icon: "pen", color: "#1b7d92" }} href="/konto/profil" />
          {inviting && <Row name="Jemanden einladen" detail="Einladungscode für ein neues Konto" badge={{ icon: "plus", color: "#5856d6" }} href="/konto/einladen" />}
        </List>
      </div>

      <Section title="Deine Uhr" footnote={`Danach richten sich nur die Hinweise in der App, nicht deine Werte.${watch === "garmin" && !garmin ? " Verbunden ist Garmin noch nicht." : ""}`}>
        <WatchChoice watch={watch} />
      </Section>

      {/* Ist Garmin gestört oder nicht eingerichtet, fehlt nur dieser Abschnitt. Eine Verbindung bleibt sichtbar, auch wenn jemand die andere Uhr wählt. Sonst ließe sie sich nicht trennen. */}
      {garmin !== undefined && (garmin || watch === "garmin") && <GarminSetting connection={garmin} />}

      <Section title="Letzte Übertragungen">
        {transfers.length === 0 ? <Card><p>Noch keine Übertragung.</p></Card> : (
          <List label="Letzte Übertragungen">
            {transfers.map(({ id, received, accepted, rejected }) => (
              <Row key={id} name={received} value={`${accepted} ${accepted === 1 ? "Wert" : "Werte"}${rejected > 0 ? `, ${rejected} abgelehnt` : ""}`} />
            ))}
          </List>
        )}
      </Section>

      <Keys kind="send" keys={keys} optional={watch === "garmin"} />
      <Keys kind="read" keys={readKeys}>
        <Card><h3>Adresse für das Programm</h3><p className={styles.address}>https://{host}/api/read</p></Card>
      </Keys>

      <div id="daten">
        <Section title="Deine Daten">
          <div className={styles.stack}>
            {downloadFailed && <Notice tone="bad">Das Herunterladen hat nicht geklappt. Versuch es später noch einmal.</Notice>}
            <List>
              <Row name="Zum Tagebuch" badge={{ icon: "book", color: "#b84f14" }} href="/tagebuch" />
              <Row name="Daten herunterladen" detail="Alles, was hier über dich gespeichert ist, als Datei" badge={{ icon: "down", color: "#1a7f44" }} href="/konto/export" standalone />
              <Row name="Alle Daten löschen" detail="Mit Rückfrage, dein Konto bleibt" badge={{ icon: "close", color: "#b3001b" }} href="/konto/loeschen" />
              <Row name="Konto löschen" detail="Alle Daten und die Anmeldung" badge={{ icon: "close", color: "#b3001b" }} href="/konto/entfernen" />
              <Row name="Datenschutz" detail="Was gespeichert wird und wer es sehen kann" badge={{ icon: "book", color: "#5856d6" }} href="/datenschutz" />
            </List>
          </div>
        </Section>
      </div>

      <Section title="Dieses Gerät" footnote="Andere Geräte bleiben angemeldet.">
        <SignOut className={styles.signOut} />
      </Section>

      {/* Ganz unten: Was hier geht, weiß erst der Browser. Der Hinweis dazu würde alles darunter verschieben, während man tippt. */}
      {publicKey && reminder && (
        <Section title="Erinnerung" footnote="Sie kommt bis zu 30 Minuten nach der Uhrzeit, und nur, wenn an dem Tag noch nichts im Tagebuch steht. Auf dem Sperrbildschirm stehen keine Werte. Beim Abmelden endet sie auf diesem Gerät.">
          <ReminderSetting publicKey={publicKey} {...reminder} />
        </Section>
      )}
    </Page>
  );
}
