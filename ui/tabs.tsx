"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef } from "react";
import type { Tab } from "./bereiche";
import styles from "./tabs.module.css";

/** Der angetippte Tab ist sofort markiert, nicht erst mit der Antwort des Servers. */
function Name({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return <span data-pending={pending || undefined}>{children}</span>;
}

/** Der Tab, der zuletzt mit der Tastatur geöffnet wurde. Gilt nur bis zur nächsten Eingabe. */
let opened: string | undefined;
function remember(href: string) {
  opened = href;
  const forget = () => {
    opened = undefined;
    removeEventListener("keydown", forget, true);
    removeEventListener("pointerdown", forget, true);
  };
  addEventListener("keydown", forget, true);
  addEventListener("pointerdown", forget, true);
}

/** Die Seiten eines Bereichs nebeneinander. Bleibt beim Scrollen oben stehen. */
export function Tabs({ tabs, at }: { tabs: Tab[]; at: string }) {
  const nav = useRef<HTMLElement>(null);
  // Mit jeder Seite entstehen die Tabs neu, erst im Platzhalter, dann mit den Werten. Ohne das hier begänne die Tastatur jedes Mal wieder ganz oben.
  useEffect(() => {
    if (opened === at && document.activeElement === document.body) nav.current!.querySelector<HTMLElement>("[aria-current]")!.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const strip = nav.current!;
    let observer: IntersectionObserver | undefined;
    // Der Rand liegt einen Pixel unter der Stelle, an der die Tabs kleben. Kleben sie, sind sie nicht mehr ganz zu sehen.
    const watch = () => {
      observer?.disconnect();
      const top = Math.ceil(parseFloat(getComputedStyle(strip).top)) + 1;
      observer = new IntersectionObserver(([entry]) => strip.toggleAttribute("data-stuck", entry!.intersectionRatio < 1 && entry!.boundingClientRect.top < top), { rootMargin: `-${top}px 0px 0px`, threshold: 1 });
      observer.observe(strip);
    };
    watch();
    addEventListener("resize", watch); // Beim Drehen kleben sie an einer anderen Stelle.
    return () => {
      observer?.disconnect();
      removeEventListener("resize", watch);
    };
  }, []);
  return (
    <nav ref={nav} className={styles.tabs} aria-label="Ansichten">
      {tabs.map(({ name, href }) => (
        <Link
          key={href} href={href} aria-current={href === at ? "page" : undefined}
          // Ein Klick ohne Maus oder Finger kommt von der Tastatur.
          onClick={({ detail }) => { if (detail === 0) remember(href); }}
        >
          <Name>{name}</Name>
        </Link>
      ))}
    </nav>
  );
}
