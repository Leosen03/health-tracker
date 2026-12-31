"use client";

import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveWorkout } from "./aktionen";
import type { Workout } from "./eingabe";
import { useRemembered } from "./gemerkt";
import { type Waiting, add, deliver, parseWaiting, remove } from "./warteschlange";

/**
 * Trainings, die noch auf dem Gerät warten. Sie gehen von selbst raus, sobald es geht.
 * Mit `saved`, den Kennungen vom Server, bleibt ein gesendetes dabei, bis die Seite es wirklich kennt. Sonst fehlte es dazwischen kurz.
 * Dazu gehören auch die aus der Liste: Die Summen kennen nur den gezeigten Zeitraum.
 */
export function useOutbox(person: string, saved?: string[] | null) {
  const [sent, setSent] = useState<Workout[]>([]);
  // Einmal angekommen, gilt nur noch der Server. Sonst stünde ein danach gelöschtes wieder da.
  if (saved && sent.some(({ id }) => saved.includes(id))) setSent(sent.filter(({ id }) => !saved.includes(id)));
  const [waiting, change] = useRemembered("wartet", person, parseWaiting);
  const [problem, setProblem] = useState<"offline" | "server">();
  const latest = useRef(waiting);
  const run = useRef({ busy: false, again: false });
  useEffect(() => { latest.current = waiting; });
  const send = useCallback(async () => {
    // Es sendet immer nur einer. Wer dazwischenkommt, löst danach eine weitere Runde aus.
    if (run.current.busy) return void (run.current.again = true);
    run.current.busy = true;
    try {
      do {
        run.current.again = false;
        let offline = false;
        const failed = await deliver(latest.current ?? [], async (workout) => {
          try {
            const answer = await saveWorkout(person, workout);
            if ("done" in answer) setSent((list) => [...list, workout]);
            return answer;
          } catch (error) {
            unstable_rethrow(error);
            offline = true;
            return { error: "Keine Verbindung." };
          }
        }, change);
        setProblem(failed ? (offline ? "offline" : "server") : undefined);
      } while (run.current.again);
    } finally {
      run.current.busy = false;
    }
  }, [person, change]);
  const open = waiting?.filter(({ refused }) => !refused).map(({ workout }) => workout.id).join(" ");
  useEffect(() => {
    if (!open) return;
    const again = () => void send();
    again();
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [open, send]);
  const arriving: Waiting[] = saved ? sent.filter(({ id }) => !waiting?.some(({ workout }) => workout.id === id)).map((workout) => ({ workout })) : [];
  return {
    waiting: [...(waiting ?? []), ...arriving], problem, retry: () => void send(),
    put: (workout: Workout) => change((list) => add(list, workout)),
    drop: (id: string) => change((list) => remove(list, id)),
  };
}
export type Outbox = ReturnType<typeof useOutbox>;
