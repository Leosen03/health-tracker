"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { useOpenRequests } from "../freunde/offen";
import { Unsaved } from "../tagebuch/ungespeichert";
import { areaHref, areas, placeOf } from "./bereiche";
import styles from "./rahmen.module.css";
import { Icon, Mark } from "./symbole";

function subscribe(update: () => void) {
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  return () => {
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
  };
}
const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

/** Navigation um alle Seiten. Auf schmalen Bildschirmen schwebt sie unten, auf breiten oben. */
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const online = useOnline();
  const current = areas.findIndex((area) => area === placeOf(path)?.area);
  // Die Markierung wandert sofort beim Antippen, nicht erst mit der Antwort des Servers.
  const [chosen, setChosen] = useState<number>();
  // Auch bei der Einwilligung: Bis dahin öffnet sich keine andere Seite. Die Datenschutzseite ist auch ohne Anmeldung zu lesen.
  const signedOut = ["/anmelden", "/registrieren", "/einwilligung", "/datenschutz"].includes(path);
  const [open, setOpen] = useOpenRequests(path, signedOut);
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setChosen(undefined);
    if (signedOut) setOpen(0); // Danach meldet sich vielleicht jemand anderes an.
  }
  const marked = chosen ?? current;

  useEffect(() => {
    // Beim Entwickeln stört ein Service Worker nur.
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
    // Safari holt eine verlassene Seite beim Zurückgehen samt alter Markierung hervor.
    const forget = () => setChosen(undefined);
    window.addEventListener("pageshow", forget);
    return () => window.removeEventListener("pageshow", forget);
  }, []);

  return (
    <>
      {!signedOut && (
        <>
          <a className={styles.skip} href="#inhalt">Zum Inhalt</a>
          <header className={styles.header}>
            <Link className={styles.brand} href="/" aria-label="Health Tracker"><Mark /></Link>
            <nav className={styles.nav} aria-label="Bereiche" style={{ "--index": Math.max(marked, 0) } as React.CSSProperties} data-none={marked < 0 || undefined}>
              {areas.map((area, index) => (
                // Jeder Bereich zeigt eigene Werte, die frisch sein sollen. Vorgeladen wird deshalb nur sein Platzhalter.
                <Link
                  key={area.name}
                  href={areaHref(area)}
                  aria-current={index === current ? "page" : undefined}
                  data-marked={index === marked || undefined}
                  onClick={(event) => !(event.metaKey || event.ctrlKey || event.shiftKey) && setChosen(index)}
                >
                  <Icon name={area.icon} /><span>{area.name}</span>
                </Link>
              ))}
            </nav>
            <div className={styles.tools}>
              <Link href="/wir/freunde" aria-label={open === 0 ? "Freunde" : `Freunde, ${open === 1 ? "eine offene Anfrage oder Einladung" : `${open} offene Anfragen oder Einladungen`}`} aria-current={path === "/wir/freunde" ? "page" : undefined}>
                <Icon name="people" />{open > 0 && <span className={styles.dot} />}
              </Link>
              <Link href="/konto" aria-label="Konto" aria-current={path === "/konto" ? "page" : undefined}><Icon name="person" /></Link>
            </div>
          </header>
        </>
      )}
      <div id="inhalt" tabIndex={-1} className={signedOut ? undefined : styles.content}>
        {!signedOut && <div role="status" className={styles.offline}>{!online && <><Icon name="offline" />Keine Internetverbindung. Du siehst den letzten Stand.</>}</div>}
        {children}
        <Suspense><Unsaved signedOut={signedOut} /></Suspense>
      </div>
    </>
  );
}
