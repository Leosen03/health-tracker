import type { Metadata } from "next";
import { getCircle } from "../../../freunde/daten";
import { NameForm } from "../../../freunde/name-formular";
import styles from "../../../konto/einstellungen.module.css";
import { requirePerson } from "../../../konto/sitzung";
import { Page, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Profil – Health Tracker" };

export default async function ProfilePage() {
  await requirePerson();
  const { profile } = await getCircle();
  return (
    <Page title="Profil" back={{ href: "/konto", name: "Konto" }} intro="So erscheinst du bei deinen Freunden.">
      <Section title="Benutzername" footnote="Wer einen Benutzernamen hat, ist für alle in dieser App zu finden. Deine E-Mail-Adresse und deine Werte sieht dadurch niemand.">
        <div className={styles.stack}><NameForm name={profile?.username} /></div>
      </Section>
    </Page>
  );
}
