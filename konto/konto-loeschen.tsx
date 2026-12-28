"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { currentSubscription } from "../mitteilungen/geraet";
import { Actions, Button, Card, Field } from "../ui/bausteine";
import { deleteAccount } from "./daten-aktionen";
import styles from "./konto.module.css";

async function run(_: unknown, form: FormData): ReturnType<typeof deleteAccount> {
  try {
    return await deleteAccount(form);
  } catch (error) {
    unstable_rethrow(error); // Die Weiterleitung nach dem Löschen ist für Next.js auch ein Fehler.
    return { error: "Keine Verbindung. Versuch es noch einmal. Kommst du dabei zur Anmeldung oder gilt dein Passwort nicht mehr, ist dein Konto schon gelöscht." };
  }
}

export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(run, null);
  return (
    <Card>
      <form action={action}>
        {/* Damit der Passwortmanager das richtige Passwort einsetzt und der Server merkt, wenn inzwischen jemand anderes angemeldet ist. */}
        <input type="hidden" name="username" autoComplete="username" value={email} />
        <Field label="Bestätige mit deinem Passwort" name="password" type="password" autoComplete="current-password" required error={pending ? undefined : state?.error} />
        <Actions><Button type="submit" look="danger" pending={pending}>Konto endgültig löschen</Button></Actions>
      </form>
    </Card>
  );
}

/**
 * Steht nach dem Löschen auf der Anmeldeseite und räumt auf, was nur dieses Gerät weiß: ein angefangenes Training und die Mitteilungen.
 * Von anderen Personen kann hier ein Training auf das Senden warten (training/gemerkt.ts), das bleibt.
 */
export function AccountDeleted({ person }: { person: string }) {
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    note.current?.focus();
    try {
      for (const key of Object.keys(localStorage)) if (key.endsWith(`:${person}`)) localStorage.removeItem(key);
    } catch {
      // Gesperrter Speicher, dann steht dort auch nichts.
    }
    currentSubscription().then((subscription) => subscription?.unsubscribe()).catch(() => {});
  }, [person]);
  return <p ref={note} role="status" tabIndex={-1} className={styles.note}>Dein Konto und alle deine Daten sind gelöscht.</p>;
}
