import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "../../../freunde/bild";
import { getCircle } from "../../../freunde/daten";
import { Friends } from "../../../freunde/freunde";
import styles from "../../../freunde/freunde.module.css";
import { NameForm } from "../../../freunde/name-formular";
import { RefreshOnReturn } from "../../../heute/aktualisieren";
import { requirePerson } from "../../../konto/sitzung";
import { List, Page, Section } from "../../../ui/bausteine";
import { Icon } from "../../../ui/symbole";

export const metadata: Metadata = { title: "Freunde – Health Tracker" };

export default async function FriendsPage() {
  await requirePerson();
  const { profile, ...circle } = await getCircle();
  return (
    <Page title="Freunde" back={{ href: "/wir", name: "Wir" }}
      intro={profile ? undefined : "Dafür brauchst du zuerst einen Benutzernamen. Er ist für alle in dieser App zu finden. Deine E-Mail-Adresse und deine Werte sieht dadurch niemand."}>
      <RefreshOnReturn />
      <div className={styles.first}><NameForm name={profile?.username} once /></div>
      {profile && (
        <>
          <Friends circle={circle} />
          <Section title="Du">
            <List>
              <li>
                <Link className={styles.person} href="/konto/profil">
                  <Avatar person={profile} />
                  <span className={styles.name}>{profile.username}<span className={styles.detail}>Name und Bild ändern</span></span>
                  <Icon name="next" />
                </Link>
              </li>
            </List>
          </Section>
        </>
      )}
    </Page>
  );
}
