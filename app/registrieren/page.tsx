import type { Metadata } from "next";
import Link from "next/link";
import styles from "../../konto/konto.module.css";
import { RegisterForm } from "../../konto/registrieren";
import { requireSignedOut } from "../../konto/sitzung";
import { isRegistrationOpen } from "../../konto/zugang";

export const metadata: Metadata = { title: "Konto anlegen – Health Tracker" };

export default async function RegisterPage() {
  await requireSignedOut();
  return (
    <main className={styles.page}>
      <h1>Konto anlegen</h1>
      {isRegistrationOpen() ? (
        <>
          <p>Der Health Tracker ist ab 16 Jahren. Du brauchst einen Einladungscode von Leandro oder Justin.</p>
          <RegisterForm />
          <p className={styles.note}><Link href="/datenschutz">Datenschutz</Link></p>
        </>
      ) : (
        <>
          <p>Die Registrierung ist noch nicht geöffnet.</p>
          <p><Link href="/anmelden">Zur Anmeldung</Link></p>
        </>
      )}
    </main>
  );
}
