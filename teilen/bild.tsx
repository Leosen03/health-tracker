"use client";

import { useEffect, useRef, useState } from "react";
import { Plate } from "../ernaehrung/teller";
import { Body, FlatBody } from "../training/figur";
import type { Load } from "../training/muskeln";
import type { Art } from "./geteilt";
import styles from "./teilen.module.css";

/** Browser erlauben nur wenige Zeichenflächen zugleich, deshalb zeichnet die Grafikkarte nur, was gerade zu sehen ist. Sonst steht dort die einfache Figur. */
function Muscles({ load }: { load: Load }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => setSeen(entries.at(-1)!.isIntersecting));
    watcher.observe(ref.current!);
    return () => watcher.disconnect();
  }, []);
  return <span ref={ref} className={styles.art} data-kind="plan" aria-hidden="true">{seen ? <Body load={load} /> : <FlatBody load={load} />}</span>;
}

/** Das Bild zu einem Plan oder Rezept. Was es zeigt, steht daneben als Text. */
export const Picture = ({ art }: { art: Art }) =>
  "load" in art ? <Muscles load={art.load} /> : <span className={styles.art} data-kind="recipe" aria-hidden="true"><Plate recipe={art.recipe} /></span>;
