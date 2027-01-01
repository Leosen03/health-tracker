import type { Metadata } from "next";
import Link from "next/link";
import styles from "../../konto/konto.module.css";

export const metadata: Metadata = { title: "Datenschutz – Health Tracker" };

/**
 * Entwurf, rechtlich noch nicht geprüft (6.17). Auch ohne Anmeldung zu lesen, damit man vor dem Anlegen eines Kontos Bescheid weiß.
 * Bekommt ein weiterer Dienst Daten oder ändert sich, wer etwas sieht, gehört es hierher.
 */
export default function PrivacyPage() {
  return (
    <main className={styles.page}>
      <h1>Datenschutz</h1>
      <p>Der Health Tracker ist eine private App von Leandro und Justin für Freunde. Er kostet nichts, zeigt keine Werbung und wertet nicht aus, wie du ihn benutzt. Ein Konto gibt es nur mit Einladung.</p>

      <h2>Was gespeichert wird</h2>
      <ul className={styles.points}>
        <li><strong>Dein Konto:</strong> E-Mail-Adresse und Passwort, das Passwort nur als Prüfsumme. Dazu Benutzername und Bild, wenn du sie angibst, und wann du eingewilligt hast.</li>
        <li><strong>Deine Gesundheitsdaten:</strong> alles, was du einträgst, importierst, von deinem iPhone senden lässt oder die App bei Garmin für dich abholt, zum Beispiel Schlaf, Puls, Gewicht, Training, Ernährung, Stimmung, Notizen und Fotos, auch die zu deinen Rezepten. Von importierten Läufen nur die Form der Strecke, keine Koordinaten. Vom Puls einzelne Messungen nur während deiner Trainings, sonst nur Werte je Stunde und Tag.</li>
        <li><strong>Freunde und Gruppen:</strong> mit wem du befreundet bist, in welchen Gruppen du bist, bei welchen Challenges du mitmachst und welche Kopien von Plänen und Rezepten du teilst.</li>
        <li><strong>Technisches:</strong> wann du dich angemeldet hast, deine Schlüssel und Übertragungen, wenn du Garmin verbindest dein Schlüssel dafür, verschlüsselt, und bei eingeschalteter Erinnerung die Adresse, unter der dein Gerät Mitteilungen bekommt.</li>
        <li><strong>Auf deinem Gerät:</strong> ein Cookie für die Anmeldung, angefangene oder noch nicht gesendete Trainings und ein paar Einstellungen. Löschst du dein Konto, merkt sich dieses Gerät noch eine Stunde lang dessen interne Nummer, damit eine alte Anmeldung nicht wieder auftaucht.</li>
      </ul>

      <h2>Wer es sehen kann</h2>
      <ul className={styles.points}>
        <li><strong>Leandro und Justin</strong> betreiben die App und <strong>könnten technisch alles lesen</strong>, auch Tagebuch und Fotos.</li>
        <li><strong>Mitglieder deiner Gruppen</strong> sehen nur die Messwerte, die bei der Gruppe stehen: meist als Schnitt, beim Gewicht die neueste Zahl mit Datum, beim Gym die Trainingstage. Machst du bei einer Challenge mit, sehen die anderen dort auch deine Summe seit dem Start und können daraus ablesen, wie viel an einem Tag dazukam. Teilst du einen Trainingsplan oder ein Rezept, sehen sie eine Kopie davon und können sie übernehmen. Was sie übernommen haben, bleibt bei ihnen, auch wenn du es zurückziehst. Dein Tagebuch und deine Fotos sieht dort niemand.</li>
        <li><strong>Alle mit Konto</strong> können deinen Benutzernamen finden. Dein Bild sehen Freunde, Mitglieder deiner Gruppen und Personen mit offener Anfrage oder Einladung.</li>
        <li><strong>Programme mit Lesezugang</strong> können den größten Teil deiner Einträge lesen, auch dein Tagebuch, aber keine Fotos. Es gibt sie nur, wenn du selbst einen Zugang erstellst.</li>
      </ul>

      <h2>Welche Dienste beteiligt sind</h2>
      <ul className={styles.points}>
        <li><strong>Supabase</strong> speichert alles in Frankfurt.</li>
        <li><strong>Vercel</strong> betreibt die App auf Servern in Frankfurt. Jede Seite und jede Eingabe läuft dort durch, und Vercel sieht deine IP-Adresse. Wir nutzen den kostenlosen Tarif. Vercels Vertrag zum Schutz personenbezogener Daten nennt ihn nicht.</li>
        <li><strong>Open Food Facts</strong> bekommt Suchwort oder Barcode, wenn du nach einem Lebensmittel suchst. Die Anfrage kommt von unserem Server, wer du bist, erfährt der Dienst nicht.</li>
        <li><strong>Garmin</strong> schickt uns Schlaf, Ruhepuls, HRV, Schritte, Body Battery, Stress, Blutsauerstoff und VO₂max, wenn du deine Uhr verbindest. Unser Server fragt dafür mit deinem Schlüssel an, Garmin sieht also, dass und wann die App abruft. „Trennen“ unter „Konto“ löscht den Schlüssel hier.</li>
        <li><strong>Apple, Google, Microsoft oder Mozilla</strong> wecken dein Gerät, wenn du die Erinnerung einschaltest. Werte stehen darin nie.</li>
      </ul>
      <p>Die Firmen hinter Supabase und Vercel sitzen außerhalb der EU. Dass jemand von dort auf die Server in Frankfurt zugreift, lässt sich nicht ganz ausschließen.</p>
      <p>Einmal pro Woche sichert Leandro die Daten verschlüsselt auf seinem PC.</p>

      <h2>Warum und wie lange</h2>
      <p>Um dir deine Werte zu zeigen und auszuwerten, auf Grundlage deiner Einwilligung und bis du sie löschst. Aus den Sicherungen verschwindet Gelöschtes nach spätestens 30 Tagen.</p>

      <h2>Was du tun kannst</h2>
      <p>Unter „Konto“ kannst du jederzeit alles herunterladen, alle Daten löschen oder dein ganzes Konto löschen. Deine Einwilligung endet dabei. Fast alles lässt sich dort, wo du es eingetragen hast, auch ändern.</p>
      <p>Bei Fragen, oder wenn etwas nicht stimmt, wende dich an Leandro oder Justin. Beschweren kannst du dich auch bei der Datenschutzbehörde deines Bundeslandes.</p>

      <p className={styles.note}><Link href="/">Zurück zur App</Link></p>
    </main>
  );
}
