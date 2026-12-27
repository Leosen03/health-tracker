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
    if (signedOut) return;
    let stopped = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      asked = Date.now();
      try {
        const answer = await fetch("/wir/freunde/offen", { cache: "no-store" });
        // Ohne Anmeldung kommt statt der Zahl die Anmeldeseite.
        if (!answer.ok || answer.redirected) return;
        const found = (await answer.json()) as { open: number };
        if (!stopped) setOpen(found.open);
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
