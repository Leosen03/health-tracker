"use client";

import { type ComponentProps, type FocusEvent, type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./seite.module.css";

type Field = HTMLInputElement | HTMLTextAreaElement;
type Options = {
  /** Speichert auch so viele Millisekunden nach dem letzten Zeichen. */
  pause?: number;
  /** Jedes Speichern fügt etwas hinzu. Halb Getipptes bleibt dann beim Wechseln der App stehen, sonst würden aus 150 erst 15 und dann 0. */
  adds?: boolean;
};

/**
 * Ein Feld, das von selbst speichert: beim Verlassen, mit der Eingabetaste, beim Wechseln der App und beim Verlassen der Seite.
 * `save` bekommt den Zeitpunkt des letzten Zeichens und sagt, was dagegen spricht.
 *
 * Den Text hält der Browser und nicht React. Sonst setzte React das Feld auf den alten Stand zurück, wenn es genau
 * zwischen dem Einfügen eines Textes und dem Ereignis dazu neu zeichnet, und das Eingefügte wäre weg.
 */
export function useDraft<Element extends Field = HTMLInputElement>(saved: string, save: (text: string, at: Date) => string | undefined, { pause, adds = false }: Options = {}) {
  const field = useRef<Element>(null);
  const [first] = useState(saved);
  const [error, setError] = useState<string>();
  /** Zählt, wie oft das Feld wieder den gespeicherten Stand zeigen soll. */
  const [, release] = useState(0);
  /** Der Text im Feld, soweit er bekannt ist. */
  const known = useRef(saved);
  /** Das Feld zeigt, was die Person getippt hat, nicht was gespeichert ist. */
  const editing = useRef(false);
  /** Getippt, aber noch nicht übergeben. */
  const open = useRef<{ text: string; at: Date } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** `done`: Danach gilt wieder, was gespeichert ist. Beim Weitertippen darf das Feld dagegen nicht springen. */
  const commit = (done: boolean) => {
    clearTimeout(timer.current);
    const waiting = open.current;
    open.current = null;
    const problem = waiting ? (waiting.text === saved ? undefined : save(waiting.text, waiting.at)) : error;
    setError(problem);
    // Was nicht geht, bleibt zum Berichtigen stehen.
    if (!done || problem) return;
    editing.current = false;
    release((count) => count + 1);
  };
  const latest = useRef(commit);
  useLayoutEffect(() => {
    // Der Browser schreibt Zeilenenden auf seine Art. Bei Getränken gibt es kein Feld für Minuten.
    if (field.current) known.current = field.current.value;
  }, []);
  useLayoutEffect(() => {
    latest.current = commit;
    const node = field.current;
    // Steht etwas Unbekanntes darin, hat gerade jemand getippt, und das Ereignis dazu kommt gleich.
    if (!node || editing.current || node.value !== known.current || node.value === saved) return;
    node.value = saved;
    known.current = node.value;
  });
  useEffect(() => {
    const hide = () => document.visibilityState === "hidden" && !adds && latest.current(true);
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      latest.current(true);
    };
  }, [adds]);

  const change = (value: string) => {
    known.current = value;
    editing.current = true;
    open.current = { text: value, at: new Date() };
    clearTimeout(timer.current);
    if (pause !== undefined) timer.current = setTimeout(() => latest.current(false), pause);
  };
  return {
    /** Für das Feld selbst. */
    props: {
      ref: field as RefObject<Element>,
      defaultValue: first,
      onChange: (event: { target: Field }) => change(event.target.value),
      // Verliert nur das Fenster den Fokus, ist das Feld weiter aktiv.
      onBlur: (event: FocusEvent<Field>) => !(adds && document.activeElement === event.currentTarget) && commit(true),
    },
    error,
    commit: () => commit(true),
    /** Rechnet mit dem, was gerade im Feld steht, und speichert das Ergebnis. */
    step: (next: (text: string) => string) => {
      if (!field.current) return;
      field.current.value = next(field.current.value);
      change(field.current.value);
      commit(true);
    },
  };
}

type InputProps = Omit<ComponentProps<"input">, "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown" | "ref">;

/** Einzeiliges Feld mit useDraft(). Die Eingabetaste speichert, ohne das Feld zu verlassen. */
export function DraftInput({ draft: { props, error, commit }, ...input }: InputProps & { draft: ReturnType<typeof useDraft<HTMLInputElement>> }) {
  const id = useId();
  return (
    <>
      <input {...input} {...props} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={error && id} onKeyDown={(event) => event.key === "Enter" && commit()} />
      {error && <p id={id} role="alert" className={styles.problem}>{error}</p>}
    </>
  );
}

export const Line = ({ name, id, children }: { name: string; id: string; children: ReactNode }) => <div className={styles.line}><label htmlFor={id}>{name}</label><div>{children}</div></div>;

/** Ein zweiter Druck nimmt die Auswahl zurück, denn nichts ist Pflicht. */
export function Choice({ chosen, label, onChoose, children }: { chosen: boolean; label?: string; onChoose: (chosen: boolean) => void; children: ReactNode }) {
  return <button type="button" aria-pressed={chosen} aria-label={label} onClick={() => onChoose(!chosen)}>{children}</button>;
}
