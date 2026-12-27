import Link from "next/link";
import { Section, List } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { Avatar } from "./bild";
import type { Circle } from "./daten";
import { Friends } from "./freunde";
import styles from "./freunde.module.css";
import { GroupList } from "./gruppen";
import { NameForm } from "./name-formular";

export const NEEDS_NAME = "Dafür brauchst du zuerst einen Benutzernamen. Er ist für alle in dieser App zu finden. Deine E-Mail-Adresse und deine Werte sieht dadurch niemand.";

/** Benutzername, Einladungen, Anfragen, Suche und Freunde. Steht unter „Freunde“ und, solange es noch niemanden gibt, auch unter „Wir“. */
export const Overview = ({ circle: { profile, friends, incoming, outgoing, groups, invitations } }: { circle: Circle }) => (
  <>
    <div className={styles.first}><NameForm name={profile?.username} once /></div>
    {invitations.length > 0 && <Section title="Einladungen"><GroupList label="Einladungen" invitations={invitations} /></Section>}
    {profile && (
      <>
        {/* An den Browser geht von den Gruppen nur, was die Rückfrage beim Entfernen braucht. */}
        <Friends circle={{ friends, incoming, outgoing }} common={groups.map(({ name, members, invited }) => ({ name, members: members.map(({ id }) => id), invited: invited.map(({ id }) => id) }))} />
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
  </>
);
