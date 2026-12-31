import styles from "./einstellungen.module.css";
import { isConsentRequired } from "./einwilligung";

/** Was „Alle Daten löschen“ und „Konto löschen“ gemeinsam entfernen. `children` nennt, was nur eine der Seiten betrifft. */
export const DeletedData = ({ children }: { children?: React.ReactNode }) => (
  <ul className={styles.points}>
    {children}
    <li>alle Messwerte und Schlafphasen</li>
    <li>alle Einträge im Tagebuch und eigene Felder</li>
    <li>alle Gewohnheiten mit ihren Haken</li>
    <li>deine gespeicherten Trainings samt Puls und Laufstrecken, eigenen Übungen und Trainingspläne und deine Trainingsziele</li>
    <li>deine eigenen Lebensmittel, deine Rezepte mit ihren Fotos, die Einkaufsliste, alles Gegessene und Getrunkene und deine Ziele dafür</li>
    <li>alle Gewichtsmessungen, Umfänge und Fotos</li>
    <li>dein Profil mit Benutzernamen und Bild, deine Freundschaften und offenen Anfragen</li>
    <li>deine Mitgliedschaft in allen Gruppen und Challenges und alles, was du dort teilst. Dort sieht niemand mehr etwas von dir. Kopien deiner Pläne und Rezepte, die andere übernommen haben, bleiben bei ihnen</li>
    <li>alle Übertragungen</li>
    <li>deine gewählte Uhr und die Auswahl für „Heute“</li>
    <li>deine Erinnerung und die Geräte dafür</li>
    {isConsentRequired() && <li>deine Einladungscodes und deine Einwilligung</li>}
    <li>alle Schlüssel und Lesezugänge, danach kann nichts mehr senden und kein Programm mehr lesen</li>
  </ul>
);

/** Was außerhalb der App liegt und deshalb bleibt. */
export const KeptOutside = ({ children }: { children?: React.ReactNode }) => (
  <ul className={styles.points}>
    {children}
    <li>die Werte in Apple Health und Garmin Connect</li>
    <li>die verschlüsselten Sicherungen auf Leandros PC, sie verschwinden nach spätestens 30 Tagen</li>
    <li>Kopien in Programmen, denen du einen Lesezugang gegeben hast</li>
  </ul>
);
