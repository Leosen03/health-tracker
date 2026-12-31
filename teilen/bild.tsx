"use client";

import { useEffect, useRef, useState } from "react";
import { Slice, SmallSlice } from "../ernaehrung/scheibe";
import { Body, FlatBody } from "../training/figur";
import type { Art } from "./geteilt";
import styles from "./teilen.module.css";

/**
 * Das Bild zu einem Plan oder Rezept. Was es zeigt, steht daneben als Text.
 * Browser erlauben nur wenige Zeichenflächen zugleich, deshalb zeichnet die Grafikkarte nur, was gerade zu sehen ist. Sonst steht dort die einfache Form.
 */
export function Picture({ art }: { art: Art }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => setSeen(entries.at(-1)!.isIntersecting));
    watcher.observe(ref.current!);
    return () => watcher.disconnect();
  }, []);
  return (
    <span ref={ref} className={styles.art} data-kind={"load" in art ? "plan" : "recipe"} aria-hidden="true">
      {"load" in art ? (seen ? <Body load={art.load} /> : <FlatBody load={art.load} />) : seen ? <Slice shares={art.shares} energy={1} level={0} /> : <SmallSlice shares={art.shares} />}
    </span>
  );
}
