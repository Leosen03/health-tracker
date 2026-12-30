"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import styles from "./ungespeichert.module.css";
import { resume, stranded, useAnyQueue, waits, wake } from "./warten";

/** Der Link ersetzt diese Seite durch eine andere. */
function leaving(event: MouseEvent) {
  const link = event.target instanceof Element && event.target.closest("a");
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!link.protocol.startsWith("http") || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
  return link.hash && link.href.split("#")[0] === location.href.split("#")[0] ? undefined : link;
}

/**
 * Sagt auf jeder Seite, wenn im Tagebuch etwas noch nicht gespeichert ist, und passt auf, dass es nicht verloren geht.
 * Was darin steht, sagt es nicht: Vielleicht meldet sich gerade jemand anderes an.
 */
export function Unsaved({ signedOut }: { signedOut: boolean }) {
  const router = useRouter();
  const queue = useAnyQueue();
  const waiting = waits(queue);
  /** Jemand wollte ohne Internet auf eine andere Seite. */
  const [held, setHeld] = useState(false);
  if (held && !waiting) setHeld(false);

  useEffect(() => {
    if (!signedOut) resume();
  }, [signedOut]);

  useEffect(() => {
    const returned = () => document.visibilityState === "visible" && wake();
    let passing = false;
    const hold = async (event: Event, again: () => void) => {
      if (passing || !stranded()) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        // Vielleicht scheitert nur das Speichern, oder das Internet ist gerade zurück. Dann geht es ohne Umweg weiter.
        await fetch("/icon.svg", { method: "HEAD", cache: "no-store" });
      } catch {
        return setHeld(true);
      }
      passing = true;
      again();
      passing = false;
    };
    const click = (event: MouseEvent) => {
      const link = leaving(event);
      if (link) void hold(event, () => link.click());
    };
    const submit = (event: SubmitEvent) => {
      const { target: form, submitter } = event;
      if (form instanceof HTMLFormElement && form.method === "get") void hold(event, () => form.requestSubmit(submitter));
    };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", returned);
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    return () => {
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", returned);
      document.removeEventListener("click", click, true);
      document.removeEventListener("submit", submit, true);
    };
  }, []);

  // Die Erinnerung wurde angetippt. Hier gewechselt, bleibt der Arbeitsspeicher erhalten, anders als beim Service Worker.
  useEffect(() => {
    const open = ({ data, ports }: MessageEvent) => {
      if (data !== "tagebuch") return;
      ports[0]?.postMessage(true);
      if (!waits()) router.push("/tagebuch");
    };
    navigator.serviceWorker?.addEventListener("message", open);
    return () => navigator.serviceWorker?.removeEventListener("message", open);
  }, [router]);

  // Der Browser fragt nach, bevor jemand die Seite schließt oder neu lädt. Safari auf dem iPhone kann das nicht.
  const { late, problem } = queue;
  const asks = waiting && problem !== "outdated";
  useEffect(() => {
    if (!asks) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [asks]);

  const reason =
    held ? "Ohne Internet öffnet sich keine andere Seite, und das Ungespeicherte ginge verloren. Bleib hier, dann wird es gesendet, sobald es geht."
    : problem === "offline" ? "Keine Verbindung. Lass die App offen, dann wird es gesendet, sobald es geht."
    : problem === "outdated" ? "Die App wurde erneuert. Schreib dir auf, was du zuletzt eingetragen hast, und lade die Seite neu."
    : problem === "signedOut" ? "Melde dich wieder an, dann wird dein Eintrag gespeichert. Lass die App so lange offen."
    : (problem ?? "Es dauert länger als sonst.");
  return (
    <div className={styles.waiting} data-low={signedOut || undefined} role="status">
      {(late || held) && waiting && (
        <div>
          <Icon name="offline" />
          <p><strong>Noch nicht gespeichert</strong> {reason}</p>
          {problem === "outdated" ? <Button look="plain" onClick={() => location.reload()}>Neu laden</Button> : problem && problem !== "signedOut" && <Button look="plain" onClick={wake}>Noch einmal versuchen</Button>}
        </div>
      )}
    </div>
  );
}
