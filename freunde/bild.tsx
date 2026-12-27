import styles from "./freunde.module.css";

/** Größer nimmt der Server nichts an. Ein Bild mit 256 Pixeln braucht als JPEG meist unter 30 KB. */
export const MAX_PICTURE = 100_000;

/** „lea_m“ wird zu LM, „lea“ zu L. */
export function initials(name: string) {
  const parts = name.split("_").filter(Boolean);
  return (parts.length ? parts : [name]).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

/** Jede Person behält ihre Farbe, auch mit neuem Namen. */
const tone = (id: string) => Number.parseInt(id.slice(-4), 16) % 5;

/**
 * Bild oder Anfangsbuchstaben. Steht immer neben dem Namen und wird deshalb nicht vorgelesen.
 * Das Bild liegt über den Buchstaben: Darf man es nicht mehr sehen oder fehlt das Netz, bleiben sie stehen.
 */
export const Avatar = ({ person: { id, username, picture }, large }: { person: { id: string; username: string; picture: string | null }; large?: boolean }) => (
  <span className={styles.avatar} data-tone={tone(id)} data-large={large || undefined} aria-hidden="true">
    {initials(username)}
    {picture && <span style={{ backgroundImage: `url(/konto/profil/bild/${picture})` }} />}
  </span>
);
