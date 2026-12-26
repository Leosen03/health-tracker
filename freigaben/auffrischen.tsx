"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Mit dem Zurück-Knopf zeigt Next.js eine gemerkte Seite. Sonst stünde dort noch, was der andere inzwischen zurückgenommen hat. */
export function RefreshOnShow() {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    // Ohne Verbindung ersetzt refresh() die Seite durch die Offline-Seite, siehe heute/aktualisieren.tsx.
    fetch("/icon.svg", { method: "HEAD", cache: "no-store" }).then(() => { if (!stopped) router.refresh(); }, () => {});
    return () => { stopped = true; };
  }, [router]);
  return null;
}
