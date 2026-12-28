import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { RefreshOnReturn } from "../heute/aktualisieren";
import { requirePerson } from "./sitzung";

/**
 * Für Ordner mit `loading.tsx`: Der Platzhalter geht sofort raus, danach kann der Server nicht mehr umleiten.
 * Deshalb prüft hier das Layout, das davor liegt. Die Seite prüft weiter selbst, denn beim Wechseln im Browser läuft das Layout nicht jedes Mal.
 * Eine Störung meldet nur die Seite. Das Layout wird vorgeladen und zeigte sie sonst noch, wenn alles wieder geht.
 * Aus demselben Grund gehören hier keine persönlichen Werte hinein.
 */
async function redirectStrangers() {
  try {
    await requirePerson();
  } catch (error) {
    unstable_rethrow(error);
  }
}

export async function SignedIn({ children }: { children: ReactNode }) {
  await redirectStrangers();
  return children;
}

/** Dazu lädt die Seite beim Zurückkehren neu. Hinter dem Platzhalter wäre das erst später bereit und verpasste eine frühe Rückkehr. */
export async function SignedInAndFresh({ children }: { children: ReactNode }) {
  await redirectStrangers();
  return <><RefreshOnReturn />{children}</>;
}
