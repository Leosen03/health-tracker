import type { ReactNode } from "react";
import styles from "./ernaehrung.module.css";

/** Ein Ring für den Anteil an einem Ziel. Ohne Ziel bleibt er leer, über dem Ziel ist er voll. Die Zahl dazu steht immer daneben. */
export function Ring({ share, width, look = "energy", children }: { share: number | null; width: number; look?: "energy" | "protein" | "fat" | "carbs" | "water"; children?: ReactNode }) {
  const circle = { cx: 50, cy: 50, r: 50 - width / 2, strokeWidth: width, pathLength: 1 };
  return (
    <span className={styles.ring} data-look={look}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle {...circle} />
        {/* Ein Anteil von 0 zeichnete wegen der runden Enden trotzdem einen Punkt. */}
        {share ? <circle {...circle} strokeDasharray={`${Math.min(share, 1)} 2`} /> : null}
      </svg>
      {children}
    </span>
  );
}
