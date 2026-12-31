"use client";

import { type PointerEvent, type ReactNode, useRef } from "react";
import styles from "./rekorde.module.css";

/** Eine Reihe von Wochen oder eine Kurve, über die man zieht. Für Tastatur und VoiceOver ist es ein Schieberegler. */
export function WeekSlider({ count, index, text, onChoose, children, tall = false, free = false, label = "Woche" }: { count: number; index: number; text: string; onChoose: (index: number) => void; children: ReactNode; tall?: boolean; /** Die Höhe kommt vom Inhalt. */ free?: boolean; label?: string }) {
  const drag = useRef<{ from: number; on: boolean }>(null);
  const slide = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onChoose(Math.min(Math.max(Math.floor(((event.clientX - box.left) / box.width) * count), 0), count - 1));
  };
  return (
    <div className={styles.slider} data-many={count > 20 || undefined} data-tall={tall || undefined} data-free={free || undefined}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { from: event.clientX, on: false }; }}
      onPointerMove={(event) => {
        // Erst seitwärts wird gezogen. Wer hier nur die Seite rollt, behält seine Woche.
        if (drag.current && (drag.current.on ||= Math.abs(event.clientX - drag.current.from) > 6)) slide(event);
      }}
      onPointerUp={(event) => { if (drag.current) slide(event); drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}>
      <input type="range" aria-label={label} min={0} max={count - 1} value={index} onChange={(event) => onChoose(Number(event.target.value))} aria-valuetext={text} />
      {children}
    </div>
  );
}
