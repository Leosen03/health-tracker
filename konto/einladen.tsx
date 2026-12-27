"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Actions, Button, Card, Field, List, Notice, Row, Section } from "../ui/bausteine";
import styles from "./einstellungen.module.css";
import type { Invite } from "./zugang";
import { createInvite, revokeInvite } from "./zugang-aktionen";

/** Der neue Code bleibt stehen, bis ein weiterer entsteht oder er zurückgezogen ist. Meldungen gelten nur für die letzte Aktion. */
type State = { fresh?: { code: string; hash: string }; revoked?: true; error?: string };

async function run({ fresh }: State, form: FormData): Promise<State> {
  try {
    if (form.has("hash")) return { fresh, ...(await revokeInvite(form)) };
    const result = await createInvite();
    return "error" in result ? { fresh, error: result.error } : { fresh: result };
  } catch (error) {
    unstable_rethrow(error); // Weiterleitungen zur Anmeldung sind für Next.js auch Fehler.
    return { fresh, error: "Keine Verbindung. Lade die Seite neu und sieh nach, ob es trotzdem geklappt hat." };
  }
}

export function Invites({ invites }: { invites: Invite[] }) {
  const [state, action, busy] = useActionState(run, {});
  const note = useRef<HTMLDivElement>(null);
  const fresh = invites.some(({ hash }) => hash === state.fresh?.hash) ? state.fresh : undefined;

  // Der Knopf verschwindet mit dem Code. Ohne neuen Platz ginge der Tastaturfokus verloren.
  useEffect(() => {
    if (state.revoked) note.current?.focus();
  }, [state]);

  const waitForIdle = (event: { preventDefault: () => void }) => busy && event.preventDefault();
  return (
    <>
      <Section title="Neuer Code" footnote="Ein Code gilt für ein Konto und sieben Tage. Gib ihn nur Personen, die du kennst.">
        <div className={styles.stack}>
          {fresh && <NewInvite key={fresh.hash} code={fresh.code} />}
          {state.error && !busy && <Notice tone="bad">{state.error}</Notice>}
          <form action={action} onSubmit={waitForIdle}><Submit look={fresh ? "secondary" : "primary"} busy={busy}>{fresh ? "Weiteren Code erstellen" : "Code erstellen"}</Submit></form>
        </div>
      </Section>
      <Section title="Offene Codes">
        <div className={styles.stack}>
          {state.revoked && !busy && <div ref={note} tabIndex={-1} className={styles.note}><Notice tone="good">Der Code ist zurückgezogen.</Notice></div>}
          {invites.length === 0 ? <Card><p>Gerade gibt es keinen offenen Code.</p></Card> : (
            <List label="Offene Codes">
              {invites.map(({ hash, created, expires }) => (
                <Row key={hash} name={`Code vom ${created}`} detail={`Gilt bis ${expires}`} badge={{ icon: "person", color: "#5856d6" }} value={
                  <form action={action} onSubmit={waitForIdle}>
                    <input type="hidden" name="hash" value={hash} />
                    <Submit look="danger" busy={busy} label={`Code vom ${created} zurückziehen`}>Zurückziehen</Submit>
                  </form>
                } />
              ))}
            </List>
          )}
        </div>
      </Section>
    </>
  );
}

/** Der Kreis dreht sich nur im gedrückten Knopf, blass sind solange alle. */
function Submit({ busy, look, label, children }: { busy: boolean; look: "primary" | "secondary" | "danger"; label?: string; children: string }) {
  return <Button type="submit" look={look} aria-label={label} pending={useFormStatus().pending} aria-disabled={busy || undefined}>{children}</Button>;
}

function NewInvite({ code }: { code: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState("");
  // Entsteht erst nach einem Tipp, also immer im Browser. Hinter dem „#“ bekommt den Code kein Server zu sehen.
  const link = `${window.location.origin}/registrieren#${code}`;
  useEffect(() => field.current?.focus(), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setSaid("Kopiert.");
    } catch {
      field.current?.select();
      setSaid("Das Kopieren ging nicht. Der Link ist markiert, kopiere ihn von Hand.");
    }
  }

  return (
    <Card>
      <Field label="Link mit deinem neuen Code" hint={`Er erscheint nur dieses eine Mal. Der Code darin zum Abtippen: ${code}`} ref={field} readOnly value={link} autoComplete="off" spellCheck={false} onFocus={(event) => event.target.select()} />
      <Actions><Button look="primary" icon="copy" onClick={copy}>Link kopieren</Button></Actions>
      <p role="status" className={styles.note}>{said}</p>
    </Card>
  );
}
