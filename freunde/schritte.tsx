"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { type ReactNode, startTransition, useActionState, useEffect, useRef, useState } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { Button, List, Notice } from "../ui/bausteine";
import type { Look } from "../ui/knopf";
import type { Told } from "./aktionen";
import { Avatar } from "./bild";
import styles from "./freunde.module.css";
import { circleChanged } from "./offen";

type Step<Place> = { place: Place; run: () => Promise<Told> };
type Note<Place> = { place: Place; tone: "good" | "bad"; text: string } | undefined;

/** Knöpfe, die sofort etwas ändern. Die Rückmeldung steht mit `noteAt` in dem Abschnitt, in dem getippt wurde. */
export function useSteps<Place extends string>() {
  const router = useRouter();
  const [note, act, pending] = useActionState(async (_: Note<Place>, { place, run }: Step<Place>): Promise<Note<Place>> => {
    try {
      const result = await run();
      circleChanged();
      return "error" in result ? { place, tone: "bad", text: result.error } : { place, tone: "good", text: result.said };
    } catch (error) {
      unstable_rethrow(error); // Weiterleitungen zur Anmeldung sind für Next.js auch Fehler.
      // Vielleicht ging nur die Antwort verloren. Ohne Internet führte das Neuladen auf eine leere Seite.
      if (navigator.onLine) router.refresh();
      return { place, tone: "bad", text: "Keine Verbindung. Lade die Seite neu und sieh nach, ob es trotzdem geklappt hat." };
    }
  }, undefined);
  const [running, setRunning] = useState<string>();

  const shown = useRef<HTMLDivElement>(null);
  // Mit der Zeile verschwindet oft auch der gedrückte Knopf. Ohne neuen Platz ginge der Tastaturfokus verloren.
  useEffect(() => {
    if (note && document.activeElement === document.body) shown.current?.focus();
  }, [note]);
  const noteAt = (place: Place) => !pending && note?.place === place && <div ref={shown} tabIndex={-1} className={styles.note}><Notice tone={note.tone}>{note.text}</Notice></div>;

  const button = (place: Place, { id, username }: { id: string; username: string }, label: string, run: Step<Place>["run"], look: Look = "secondary", question?: string) => {
    const key = `${place} ${label} ${id}`;
    // Der Name gehört für Screenreader dazu, sonst hießen alle Knöpfe gleich.
    return (
      <Button look={look} aria-label={`${label}: ${username}`} pending={pending && running === key} aria-disabled={pending} onClick={() => {
        if (pending || (question && !window.confirm(question))) return;
        setRunning(key);
        startTransition(() => act({ place, run }));
      }}>{label}</Button>
    );
  };

  return { note, noteAt, button };
}

export const People = ({ label, children }: { label: string; children: ReactNode }) => <WhenReady><List label={label}>{children}</List></WhenReady>;

export const PersonRow = ({ person, detail, buttons }: { person: Parameters<typeof Avatar>[0]["person"]; detail?: string; buttons?: ReactNode }) => (
  <li>
    <div className={styles.person}>
      <Avatar person={person} />
      <div className={styles.beside}>
        <span className={styles.name}>{person.username}{detail && <span className={styles.detail}>{detail}</span>}</span>
        {buttons && <span className={styles.buttons}>{buttons}</span>}
      </div>
    </div>
  </li>
);
