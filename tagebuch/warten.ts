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

export const { add, wake } = queue;

/** Was in diesem Konto noch unterwegs ist. */
export function useQueue(owner: string): Snapshot {
  const snapshot = useSyncExternalStore(queue.subscribe, queue.snapshot, () => EMPTY);
  useEffect(() => {
    queue.open(owner);
    const returned = () => document.visibilityState === "visible" && wake();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", returned);
    return () => {
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", returned);
    };
  }, [owner]);
  return snapshot.owner === owner ? snapshot : EMPTY;
}
