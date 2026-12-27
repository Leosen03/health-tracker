import styles from "./ernaehrung.module.css";
import { type DayTotal, compare } from "./protokoll";

export const format = (value: number, digits = 0) => value.toLocaleString("de-DE", { maximumFractionDigits: digits });
const without = (count: number) => `${count} ${count === 1 ? "Eintrag" : "Einträge"} ohne Angabe`;

/** Summe zum Ziel. Fehlen bei Einträgen Angaben, ist die Summe nur eine Untergrenze. Über dem Ziel bleibt der Balken voll, die Zahl stimmt. */
export function Total({ name, unit, total, goal, look }: { name: string; unit: string; total: DayTotal; goal: number | null; look: "energy" | "protein" | "fat" | "carbs" | "water" }) {
  // Ohne Einträge ist die Summe 0. Fehlt die Angabe bei allen, ist sie unbekannt.
  const value = total.value ?? (total.missing ? null : 0);
  // Wasser so genau, wie es eingetippt wird. Gramm unter 10 mit einer Stelle, sonst ganz.
  const number = value === null ? null : format(value, unit === "ml" || (unit === "g" && value < 10) ? 1 : 0);
  const rest = goal === null ? ` ${unit}` : ` von ${format(goal)} ${unit}`;
  const least = total.missing > 0 && number !== null;
  const share = compare(value, goal)?.share;
  return (
    <div className={styles.total} data-look={look} role="group" aria-label={name}>
      <span className={styles.totalName}>{name}</span>
      <span className={styles.totalValue}>
        {number === null ? "keine Angabe" : <>{least && <small>mindestens </small>}<strong>{number}</strong><small>{rest}</small></>}
      </span>
      {share !== undefined && (
        <div className={styles.bar} role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={goal!} aria-valuenow={Math.min(value!, goal!)}
          aria-valuetext={`${least ? "mindestens " : ""}${number}${rest}`}>
          <span style={{ transform: `scaleX(${Math.min(share, 1)})` }} />
        </div>
      )}
      {total.missing > 0 && <span className={styles.totalNote}>{without(total.missing)}</span>}
    </div>
  );
}
