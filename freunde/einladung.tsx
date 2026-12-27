"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { startTransition, useActionState, useState } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, Button, Notice } from "../ui/bausteine";
import type { Told } from "./aktionen";
import type { Invitation } from "./daten";
import { answerInvite } from "./gruppen-aktionen";
import { circleChanged } from "./offen";

/** Zusagen oder ablehnen. Danach geht es zur Gruppe oder zurück zu „Wir“. */
export function InviteAnswer({ invitation: { id, metrics } }: { invitation: Pick<Invitation, "id" | "metrics"> }) {
  const router = useRouter();
  const [chosen, choose] = useState<boolean>();
  const [state, answer, pending] = useActionState(async (_: Told | undefined, accept: boolean): Promise<Told> => {
    try {
      const told = await answerInvite(id, accept, metrics);
      circleChanged();
      return told;
    } catch (error) {
      unstable_rethrow(error); // Auch der Sprung zur nächsten Seite ist für Next.js ein Fehler.
      // Vielleicht ging nur die Antwort verloren. Ohne Internet führte das Neuladen auf eine leere Seite.
      if (navigator.onLine) router.refresh();
      return { error: "Keine Verbindung. Lade die Seite neu und sieh nach, ob es trotzdem geklappt hat." };
    }
  }, undefined);
  const button = (accept: boolean, label: string) => (
    <Button look={accept ? "primary" : "plain"} pending={pending && chosen === accept} aria-disabled={pending} onClick={() => {
      if (pending) return;
      choose(accept);
      startTransition(() => answer(accept));
    }}>{label}</Button>
  );
  return (
    <WhenReady>
      <div>
        {!pending && state && "error" in state && <Notice tone="bad">{state.error}</Notice>}
        <Actions>{button(true, "Beitreten und teilen")}{button(false, "Ablehnen")}</Actions>
      </div>
    </WhenReady>
  );
}
