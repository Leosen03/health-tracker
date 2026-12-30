"use client";

import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import styles from "./seite.module.css";

/**
 * Ein Feld, das von selbst speichert: beim Verlassen, mit der Eingabetaste, beim Wechseln der App und beim Verlassen der Seite.
 * Mit `pause` auch so lange nach dem letzten Zeichen. `save` bekommt den Zeitpunkt des letzten Zeichens und sagt, was dagegen spricht.
 */
export function useDraft(saved: string, save: (text: string, at: Date) => string | undefined, pause?: number) {
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();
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
    if (done && !problem) setText(undefined);
  };
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    const hide = () => document.visibilityState === "hidden" && latest.current(true);
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      latest.current(true);
    };
  }, []);

  const change = (value: string) => {
    setText(value);
    open.current = { text: value, at: new Date() };
    clearTimeout(timer.current);
    if (pause !== undefined) timer.current = setTimeout(() => latest.current(false), pause);
  };
  return { value: text ?? saved, error, change, commit: () => commit(true) };
}

type InputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "onBlur" | "onKeyDown">;

/** Einzeiliges Feld mit useDraft(). Die Eingabetaste speichert, ohne das Feld zu verlassen. */
export function DraftInput({ draft: { value, error, change, commit }, ...input }: InputProps & { draft: ReturnType<typeof useDraft> }) {
  const id = useId();
  return (
    <>
      <input {...input} autoComplete="off" value={value} aria-invalid={error ? true : undefined} aria-describedby={error && id} onChange={(event) => change(event.target.value)} onBlur={commit} onKeyDown={(event) => event.key === "Enter" && commit()} />
      {error && <p id={id} role="alert" className={styles.problem}>{error}</p>}
    </>
  );
}

export const Line = ({ name, id, children }: { name: string; id: string; children: ReactNode }) => <div className={styles.line}><label htmlFor={id}>{name}</label><div>{children}</div></div>;

/** Ein zweiter Druck nimmt die Auswahl zurück, denn nichts ist Pflicht. */
export function Choice({ chosen, label, onChoose, children }: { chosen: boolean; label?: string; onChoose: (chosen: boolean) => void; children: ReactNode }) {
  return <button type="button" aria-pressed={chosen} aria-label={label} onClick={() => onChoose(!chosen)}>{children}</button>;
}
