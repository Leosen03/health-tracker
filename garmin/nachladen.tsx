"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Holt im Hintergrund Neues von Garmin und zeigt es danach ohne Neuladen. Bewusst keine Server Action: Die nächste müsste warten, bis Garmin geantwortet hat. */
export function FetchGarmin() {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    const ask = async () => {
      try {
        const response = await fetch("/konto/garmin", { method: "POST", redirect: "manual" });
        if (response.ok && (await response.json()).tried && !stopped) router.refresh();
      } catch {
        // Ohne Internet bleibt stehen, was da ist. Sobald es wieder geht, fragt die App noch einmal.
        if (!stopped) window.addEventListener("online", ask, { once: true });
      }
    };
    ask();
    return () => {
      stopped = true;
      window.removeEventListener("online", ask);
    };
  }, [router]);
  return null;
}
