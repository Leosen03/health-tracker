"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { record } from "./aktionen";
import { type Answer, EMPTY, type Snapshot, createQueue } from "./senden";

/** Eine für die ganze App, solange sie offen ist. Auf dem Server bleibt sie leer, dort gehörte sie allen gemeinsam. */
const queue = createQueue(async (owner, input): Promise<Answer> => {
  try {
    return await record(owner, input);
  } catch (error) {
    if (unstable_isUnrecognizedActionError(error)) return "outdated";
    try {
      unstable_rethrow(error);
    } catch {
      return "signedOut"; // Next.js wechselt selbst zur Anmeldung.
    }
    return "offline";
  }
});

export const { add, wake, resume, dismiss } = queue;

/** Etwas ist noch nicht gespeichert. */
export const waits = ({ inputs }: Snapshot = queue.snapshot()) => inputs.some(({ savedAt }) => savedAt === null);

/** Etwas wartet, und es gibt wohl keine Verbindung. Ein Wechsel der Seite scheitert dann, der Browser lädt neu, und der Arbeitsspeicher ist leer. */
export const stranded = () => waits() && (!navigator.onLine || queue.snapshot().problem === "offline");

/** Der Stand für alle Konten. Nur für Angaben, die nichts über den Inhalt verraten. */
export const useAnyQueue = () => useSyncExternalStore(queue.subscribe, queue.snapshot, () => EMPTY);

/** Was in diesem Konto noch unterwegs ist. */
export function useQueue(owner: string): Snapshot {
  const snapshot = useAnyQueue();
  useEffect(() => queue.open(owner), [owner]);
  return snapshot.owner === owner ? snapshot : EMPTY;
}
