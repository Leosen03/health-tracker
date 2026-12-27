"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const shown = new Set<string>();

/**
 * Mit dem Zurück-Knopf zeigt Next.js eine gemerkte Seite. Sonst stünde dort noch, was jemand mitgenommen hat, der die Gruppe inzwischen verlassen hat.
 * `version` ist bei jedem Berechnen der Seite neu. Kommt eine ein zweites Mal vor, ist die Seite gemerkt.
 */
export function RefreshWhenRemembered({ version }: { version: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!shown.has(version)) {
      shown.add(version);
      return;
    }
    let stopped = false;
    // Ohne Verbindung ersetzt refresh() die Seite durch die Offline-Seite, siehe heute/aktualisieren.tsx.
    fetch("/icon.svg", { method: "HEAD", cache: "no-store" }).then(() => { if (!stopped) router.refresh(); }, () => {});
    return () => { stopped = true; };
  }, [router, version]);
  return null;
}
