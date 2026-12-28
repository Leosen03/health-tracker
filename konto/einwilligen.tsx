"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState, useSyncExternalStore } from "react";
import { Problem, SubmitButton } from "./formulare";
import styles from "./konto.module.css";
import { giveConsent } from "./zugang-aktionen";

async function run(_: unknown, form: FormData): ReturnType<typeof giveConsent> {
  try {
    return await giveConsent(form);
  } catch (error) {
    unstable_rethrow(error);
    return { error: "Keine Verbindung. Versuch es noch einmal, sobald du wieder Internet hast." };
  }
}

const never = () => () => {};

/** `version` ist die Fassung des Textes, der gerade auf der Seite steht. */
export function ConsentForm({ version }: { version: string }) {
  const [state, action, pending] = useActionState(run, null);
  const ready = useSyncExternalStore(never, () => true, () => false);
  const [age, setAge] = useState(false);
  const [consent, setConsent] = useState(false);
  return (
    <form action={action}>
      <fieldset className={`${styles.form} ${styles.fields}`} disabled={!ready}>
        <input type="hidden" name="version" value={version} />
        <label className={styles.check}><input type="checkbox" name="age" required checked={age} onChange={(event) => setAge(event.target.checked)} />Ich bin mindestens 16 Jahre alt.</label>
        <label className={styles.check}><input type="checkbox" name="consent" required checked={consent} onChange={(event) => setConsent(event.target.checked)} />Ich willige ausdrücklich ein, dass der Health Tracker meine Gesundheitsdaten wie hier beschrieben speichert und auswertet.</label>
        <Problem>{pending ? undefined : state?.error}</Problem>
        <SubmitButton pending={pending}>Zustimmen und weiter</SubmitButton>
      </fieldset>
    </form>
  );
}
