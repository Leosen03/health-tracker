import type { Metadata } from "next";
import { getCircle } from "../../../freunde/daten";
import { NameForm } from "../../../freunde/name-formular";
import styles from "../../../konto/einstellungen.module.css";
import { requirePerson } from "../../../konto/sitzung";
import { List, Page, Row, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Freunde – Health Tracker" };

export default async function FriendsPage() {
  await requirePerson();
  const { profile } = await getCircle();
  return (
    <Page title="Freunde" back={{ href: "/wir", name: "Wir" }} intro={profile ? undefined : "Damit dich andere finden, brauchst du zuerst einen Benutzernamen."}>
      <Section title="Dein Name" footnote="Wer einen Benutzernamen hat, ist für alle in dieser App zu finden. Deine E-Mail-Adresse und deine Werte sieht dadurch niemand.">
        <div className={styles.stack}>
          <NameForm name={profile?.username} once />
          {profile && <List><Row name={profile.username} detail="Benutzername ändern" href="/konto/profil" /></List>}
        </div>
      </Section>
    </Page>
  );
}
