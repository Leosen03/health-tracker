"use client";

import { useEffect, useMemo, useRef } from "react";
import { boxOf, cropOf, partFor } from "./ausschnitt";
import { FlatBody, painter } from "./figur";
import styles from "./uebersicht.module.css";
import { type Load, muscleKeys } from "./muskeln";

/** Maße in Punkten, wie im Aussehen. */
const [WIDTH, HEIGHT] = [118, 78];

// Browser erlauben nur wenige Flächen mit Grafikkarte. Deshalb malt eine einzige alle Bilder, und jedes ist eine Kopie davon.
let shared: { canvas: HTMLCanvasElement; painter: NonNullable<ReturnType<typeof painter>> } | null = null;
function getShared() {
  if (shared?.canvas.getContext("webgl")?.isContextLost()) shared = null;
  if (!shared) {
    const canvas = document.createElement("canvas");
    const ready = painter(canvas);
    if (ready) shared = { canvas, painter: ready };
  }
  return shared;
}

// Die Fläche einzurichten hält die Seite einmal spürbar auf. Erst sollen die anderen Tabs vorgeladen sein, solange steht die einfache Figur da.
const AFTER_START = 500;
// Eins je Bild, damit die Seite dabei bedienbar bleibt.
const jobs = new Set<() => void>();
let timer = 0;
function work() {
  timer = 0;
  const [job] = jobs;
  if (!job) return;
  jobs.delete(job);
  job();
  if (jobs.size) timer = requestAnimationFrame(work);
}
function enqueue(job: () => void) {
  jobs.add(job);
  timer ||= shared ? requestAnimationFrame(work) : window.setTimeout(work, AFTER_START);
  return () => void jobs.delete(job);
}

/** Kleines Bild der geforderten Muskeln. Es steht immer neben dem Namen des Trainings und wird nicht vorgelesen. */
export function MusclePicture({ load }: { load: Load }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const part = partFor(load);
  // `load` entsteht bei jedem Zeichnen neu. Neu gemalt wird nur, wenn sich die Werte ändern.
  const key = muscleKeys.map((muscle) => (load[muscle] ?? 0).toFixed(3)).join(" ");
  const heat = useMemo(() => key.split(" ").map(Number), [key]);
  useEffect(() => enqueue(() => {
    const canvas = ref.current;
    const source = canvas && getShared();
    const target = canvas?.getContext("2d");
    if (!source || !target) return;
    const sharp = Math.min(devicePixelRatio, 2);
    const [width, height] = [Math.round(WIDTH * sharp), Math.round(HEIGHT * sharp)];
    const { full, top } = cropOf(part, width, height);
    source.painter.resize(width, full);
    source.painter.paint(heat);
    canvas.width = width;
    canvas.height = height;
    target.drawImage(source.canvas, 0, -top);
    canvas.dataset.drawn = "";
  }), [heat, part]);
  return <span className={styles.picture} aria-hidden="true"><canvas ref={ref} /><FlatBody load={load} box={boxOf(part, WIDTH, HEIGHT)} /></span>;
}
