"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useActionState, useState, useSyncExternalStore } from "react";
import { Problem, SubmitButton, fieldState } from "./formulare";
import styles from "./konto.module.css";
import { register } from "./zugang-aktionen";

async function run(_: unknown, form: FormData): ReturnType<typeof register> {
  try {
    return await register(form);
  } catch (error) {
    unstable_rethrow(error); // Die Weiterleitung nach dem Anlegen ist für Next.js auch ein Fehler.
    return { error: "Keine Verbindung. Versuch zuerst, dich anzumelden, vielleicht hat es trotzdem geklappt.", signIn: true };
  }
}

function subscribe(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

export function RegisterForm() {
  const [state, action, pending] = useActionState(run, null);
  // Der Link trägt den Code hinter dem „#“. Diesen Teil bekommt kein Server zu sehen, er steht also in keinem Protokoll. Null, bis die Seite geladen ist.
  const invited = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
  const [code, setCode] = useState<string>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const problem = pending ? null : state;
  /** Verknüpft ein Feld mit seinem Hinweis und der Meldung, die es betrifft. */
  const at = (field: string, hint?: string) => {
    const wrong = fieldState(problem?.field === field ? problem.error : undefined);
    return { ...wrong, "aria-describedby": [hint, wrong["aria-describedby"]].filter(Boolean).join(" ") || undefined };
  };

  return (
    <form action={action}>
      {/* Vorher Getipptes würde React verwerfen. */}
      <fieldset className={`${styles.form} ${styles.fields}`} disabled={invited === null}>
        <label htmlFor="code">Einladungscode</label>
        <input id="code" name="code" value={code ?? invited ?? ""} onChange={(event) => setCode(event.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required {...at("code")} />
        <label htmlFor="email">E-Mail</label>
        <input id="email" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required {...at("email", "email-hint")} />
        <p id="email-hint" className={styles.hint}>Prüfe sie genau, wir schicken keine Mail zur Bestätigung.</p>
        <label htmlFor="password">Passwort</label>
        <input id="password" name="password" type={visible ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} minLength={16} required {...at("password", "password-hint")} />
        <p id="password-hint" className={styles.hint}>Mindestens 16 Zeichen, am besten aus einem Passwortmanager. Vergisst du es, kann es nur ein Verwalter der App neu setzen.</p>
        <label className={styles.check}><input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />Passwort anzeigen</label>
        <Problem>{problem?.error}</Problem>
        <SubmitButton pending={pending}>Konto anlegen</SubmitButton>
      </fieldset>
      <p className={styles.note}>{problem?.signIn ? <Link href="/anmelden">Zur Anmeldung</Link> : <>Schon ein Konto? <Link href="/anmelden">Anmelden</Link></>}</p>
    </form>
  );
}
