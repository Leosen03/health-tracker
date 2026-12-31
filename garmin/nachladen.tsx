"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Holt im Hintergrund Neues von Garmin und zeigt es danach ohne Neuladen. Bewusst keine Server Action: Die nächste müsste warten, bis Garmin geantwortet hat. */
export function FetchGarmin() {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    fetch("/konto/garmin", { method: "POST", redirect: "manual" })
      .then(async (response) => {
        if (response.ok && (await response.json()).tried && !stopped) router.refresh();
      })
      .catch(() => {}); // Ohne Internet bleibt stehen, was da ist.
    return () => {
      stopped = true;
    };
  }, [router]);
  return null;
}
