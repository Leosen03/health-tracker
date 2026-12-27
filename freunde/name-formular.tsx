"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useLayoutEffect, useRef, useState } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, Button, Card, Field, Notice } from "../ui/bausteine";
import { saveUsername } from "./aktionen";

/** Benutzernamen wählen oder ändern. Mit `once` verschwindet das Formular, sobald es einen Namen gibt. */
export function NameForm({ name, once }: { name?: string; once?: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(name ?? "");
  const [state, action, pending] = useActionState(async (): Promise<Awaited<ReturnType<typeof saveUsername>>> => {
    try {
      const result = await saveUsername(text);
      if ("name" in result) setText(result.name);
      return result;
    } catch (error) {
      unstable_rethrow(error); // Weiterleitungen zur Anmeldung sind für Next.js auch Fehler.
      // Vielleicht ging nur die Antwort verloren. Ohne Internet führte das Neuladen auf eine leere Seite.
      if (navigator.onLine) router.refresh();
      return { error: "Keine Verbindung. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };
    }
  }, undefined);

  const note = useRef<HTMLDivElement>(null);
  const gone = Boolean(once && name && state);
  // Das Formular verschwindet. Ohne neuen Platz ginge der Tastaturfokus verloren.
  // Noch vor dem Anzeigen, sonst nähme der Hinweis dem Suchfeld darunter den Fokus wieder weg.
  useLayoutEffect(() => {
    if (gone) note.current?.focus();
  }, [gone]);

  if (once && name) return gone && <div ref={note} tabIndex={-1}><Notice tone="good">Du heißt jetzt {name}.</Notice></div>;
  return (
    <>
      <Card>
        <form action={action}>
          <WhenReady>
            <Field label="Benutzername" name="username" value={text} onChange={(event) => setText(event.target.value)} hint="3 bis 20 Zeichen: a bis z, Ziffern und Unterstrich."
              maxLength={40} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} required error={!pending && state && "error" in state ? state.error : undefined} />
          </WhenReady>
          <Actions><Button type="submit" look="primary" pending={pending}>Speichern</Button></Actions>
        </form>
      </Card>
      {!pending && state && "name" in state && <Notice tone="good">Gespeichert. Du heißt jetzt {state.name}.</Notice>}
    </>
  );
}
