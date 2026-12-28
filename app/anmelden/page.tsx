import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "../../konto/formulare";
import styles from "../../konto/konto.module.css";
import { requireSignedOut } from "../../konto/sitzung";
import { isRegistrationOpen } from "../../konto/zugang";

export const metadata: Metadata = { title: "Anmelden – Health Tracker" };

export default async function SignInPage() {
  await requireSignedOut();
  return (
    <main className={styles.page}>
      <h1>Anmelden</h1>
      <SignInForm />
      {isRegistrationOpen() && <p className={styles.note}>Du hast einen Einladungscode? <Link href="/registrieren">Konto anlegen</Link></p>}
    </main>
  );
}
