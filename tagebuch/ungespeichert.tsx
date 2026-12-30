"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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

/** „Zurück“ und „Vor“. Next.js hört auch darauf, und wer sich zuerst anmeldet, ist zuerst dran. In einem Effekt wäre es zu spät. */
const traversal: { hold: ((event: PopStateEvent) => void) | null } = { hold: null };
if (typeof window !== "undefined") window.addEventListener("popstate", (event) => traversal.hold?.(event));

/** Vielleicht scheitert nur das Speichern, oder das Internet ist gerade zurück. */
async function reachable() {
  try {
    await fetch("/icon.svg", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(3000) });
    return true;
  } catch {
    return false;
  }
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

  /** Wo wir gerade sind, samt dem, was Next.js sich dazu im Verlauf merkt. */
  const here = useRef<{ state: unknown; href: string }>(null);
  usePathname();
  useSearchParams();
  useEffect(() => {
    here.current = { state: history.state, href: location.href };
  });

  useEffect(() => {
    const returned = () => document.visibilityState === "visible" && wake();
    let passing = false;
    const hold = async (event: Event, again: () => void) => {
      if (passing || !stranded()) return;
      event.preventDefault();
      event.stopPropagation();
      if (!(await reachable())) return setHeld(true);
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
      // Nur ein Formular mit eigener Adresse öffnet eine Seite. Die anderen arbeiten auf der Seite, ein Lauf etwa auch ohne Internet.
      if (form instanceof HTMLFormElement && form.method === "get" && form.getAttribute("action")?.startsWith("/")) void hold(event, () => form.requestSubmit(submitter));
    };
    let returning = false;
    traversal.hold = async (event) => {
      const from = here.current;
      if (returning || !stranded() || !from || from.href.split("#")[0] === location.href.split("#")[0]) {
        returning = false;
        return;
      }
      // Der Browser steht schon auf der anderen Adresse. Next.js erfährt davon nichts, und unsere kommt wieder obenauf.
      event.stopImmediatePropagation();
      history.pushState(from.state, "", from.href);
      if (!(await reachable())) return setHeld(true);
      returning = true;
      history.back();
    };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", returned);
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    return () => {
      traversal.hold = null;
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
