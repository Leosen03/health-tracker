import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { SignInForm } from "../../konto/formulare";
import { DELETED_COOKIE } from "../../konto/geloescht";
import { AccountDeleted } from "../../konto/konto-loeschen";
import styles from "../../konto/konto.module.css";
import { requireSignedOut } from "../../konto/sitzung";
import { isRegistrationOpen } from "../../konto/zugang";

export const metadata: Metadata = { title: "Anmelden – Health Tracker" };

export default async function SignInPage() {
  await requireSignedOut();
  const deleted = (await cookies()).get(DELETED_COOKIE)?.value;
  return (
    <main className={styles.page}>
      <h1>Anmelden</h1>
      {deleted && <AccountDeleted person={deleted} />}
      <SignInForm />
      {isRegistrationOpen() && <p className={styles.note}>Du hast einen Einladungscode? <Link href="/registrieren">Konto anlegen</Link></p>}
      <p className={styles.note}><Link href="/datenschutz">Datenschutz</Link></p>
    </main>
  );
}
