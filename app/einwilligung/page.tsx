import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ConsentForm } from "../../konto/einwilligen";
import { CONSENT_VERSION } from "../../konto/einwilligung";
import styles from "../../konto/konto.module.css";
import { requirePerson } from "../../konto/sitzung";
import { SignOut } from "../../mitteilungen/abmelden";

export const metadata: Metadata = { title: "Einwilligung – Health Tracker" };

/** Entwurf, rechtlich noch nicht geprüft (6.17). Ändert sich der Inhalt, gehört eine neue Fassung in konto/einwilligung.ts. */
export default async function ConsentPage({ searchParams }: PageProps<"/einwilligung">) {
  const { email, consent } = await requirePerson({ withoutConsent: true });
  if (consent) redirect("/");
  const downloadFailed = (await searchParams).download === "fehler";
  return (
    <main className={styles.page}>
      <h1>Deine Einwilligung</h1>
      <p>Der Health Tracker speichert Gesundheitsdaten. Dafür braucht er deine ausdrückliche Zustimmung. Sie ist freiwillig, ohne sie lässt sich die App aber nicht nutzen.</p>
      <h2>Was gespeichert wird</h2>
      <p>Alles, was du einträgst oder von deiner Uhr senden lässt: zum Beispiel Schlaf, Puls, Gewicht, Training, Ernährung, Stimmung, Notizen und Fotos. Dazu deine E-Mail-Adresse und dein Profil.</p>
      <h2>Wofür</h2>
      <p>Um dir deine Werte zu zeigen und auszuwerten. Andere Nutzer sehen Werte nur, wenn du mit ihnen in einer Gruppe bist, und nur die dort genannten. Es gibt keine Werbung, und deine Daten werden nicht verkauft.</p>
      <h2>Wer sie lesen kann</h2>
      <p>Leandro und Justin betreiben die App. <strong>Sie könnten technisch alles lesen</strong>, auch Tagebuch und Fotos. Gespeichert wird bei Supabase in der EU, die App läuft bei Vercel auf Servern in Frankfurt.</p>
      <p>Alles Weitere steht unter <Link href="/datenschutz">Datenschutz</Link>.</p>
      <h2>Widerrufen</h2>
      <p>Das geht jederzeit für die Zukunft: Mit „Alle Daten löschen“ unter „Konto“ endet auch diese Einwilligung. Mit „Konto löschen“ verschwindet auch deine Anmeldung. Verschlüsselte Sicherungen auf Leandros PC verschwinden nach spätestens 30 Tagen.</p>
      <ConsentForm version={CONSENT_VERSION} />
      <h2>Nicht zustimmen</h2>
      <p>Dann bleibt die App für das Konto {email} geschlossen. Schon Gespeichertes kannst du mitnehmen oder löschen.</p>
      {downloadFailed && <p id="download" className={styles.problem} role="alert">Das Herunterladen hat nicht geklappt. Versuch es später noch einmal.</p>}
      <ul className={styles.choices}>
        <li><a href="/konto/export">Daten herunterladen</a></li>
        <li><Link href="/konto/loeschen">Alle Daten löschen</Link></li>
        <li><Link href="/konto/entfernen">Konto löschen</Link></li>
      </ul>
      <SignOut className={styles.form} />
    </main>
  );
}
