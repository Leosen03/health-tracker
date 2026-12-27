"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Notice } from "../ui/bausteine";
import styles from "./freunde.module.css";

/**
 * Bestätigt unter „Wir“ die erste Freundschaft. Mit ihr wechselt dort die ganze Ansicht, und die Meldung neben dem
 * gedrückten Knopf verschwindet mit ihm. `alone`: Es steht noch die Suche da.
 */
export function FirstFriend({ alone, name }: { alone: boolean; name?: string }) {
  const [began] = useState(alone);
  const shown = useRef<HTMLDivElement>(null);
  const now = began && !alone && name !== undefined;
  // Ohne neuen Platz ginge der Tastaturfokus mit dem Knopf verloren.
  useLayoutEffect(() => {
    if (now && document.activeElement === document.body) shown.current?.focus();
  }, [now]);
  return now && <div className={styles.first}><div ref={shown} tabIndex={-1} className={styles.note}><Notice tone="good">Du und {name} seid jetzt Freunde.</Notice></div></div>;
}
