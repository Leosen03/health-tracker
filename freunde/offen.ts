"use client";

import { useEffect, useState } from "react";

/** Meldet dem Rahmen, dass sich Anfragen oder Einladungen geändert haben können. */
const CHANGED = "kreis-geaendert";
export const circleChanged = () => window.dispatchEvent(new Event(CHANGED));

/** So lange gilt eine Antwort beim Blättern außerhalb von „Wir“. */
const FRESH = 60_000;
let asked = 0;

/** Wie viele Anfragen und Einladungen auf eine Antwort warten. Ohne Netz oder bei einer Störung bleibt der letzte Stand. */
export function useOpenRequests(path: string, signedOut: boolean) {
  const [open, setOpen] = useState(0);
  useEffect(() => {
    if (signedOut) {
      asked = 0; // Die Antwort galt für das vorige Konto.
      return;
    }
    let stopped = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        // Ohne Anmeldung führt die Adresse zur Anmeldeseite. Die soll hier nicht laden: Ungelesen hielte sie eine Verbindung offen.
        const answer = await fetch("/wir/freunde/offen", { cache: "no-store", redirect: "manual" });
        if (!answer.ok) return;
        const found = (await answer.json()) as { open: number };
        if (stopped) return; // Inzwischen steht eine andere Seite da, die selbst fragt.
        asked = Date.now();
        setOpen(found.open);
      } catch {}
    };
    if (path.startsWith("/wir") || Date.now() - asked > FRESH) void ask();
    window.addEventListener(CHANGED, ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      stopped = true;
      window.removeEventListener(CHANGED, ask);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [path, signedOut]);
  return [open, setOpen] as const;
}
