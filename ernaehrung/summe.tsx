import styles from "./ernaehrung.module.css";
import { type DayTotal, compare } from "./protokoll";

export const format = (value: number, digits = 0) => value.toLocaleString("de-DE", { maximumFractionDigits: digits });
const without = (count: number) => `${count} ${count === 1 ? "Eintrag" : "Einträge"} ohne Angabe`;

export type Look = "energy" | "protein" | "fat" | "carbs" | "water";
type Reading = ReturnType<typeof read>;

/** Eine Summe, fertig zum Anzeigen. Fehlen bei Einträgen Angaben, ist sie nur eine Untergrenze. */
export function read(total: DayTotal, goal: number | null, unit: string) {
  // Ohne Einträge ist die Summe 0. Fehlt die Angabe bei allen, ist sie unbekannt.
  const value = total.value ?? (total.missing ? null : 0);
  // Wasser so genau, wie es eingetippt wird. Gramm unter 10 mit einer Stelle, sonst ganz.
  const number = value === null ? null : format(value, unit === "ml" || (unit === "g" && value < 10) ? 1 : 0);
  return { value, number, goal, unit, least: total.missing > 0 && number !== null, share: compare(value, goal)?.share ?? null, note: total.missing > 0 ? without(total.missing) : null };
}

/** Macht aus einem Ring oder Balken eine Anzeige, die auch ein Screenreader versteht. Ohne Ziel bleibt es ein bloßes Bild. */
export const meter = (name: string, { value, number, goal, unit, least, share }: Reading) => (share === null ? {} : {
  role: "meter", "aria-label": name, "aria-valuemin": 0, "aria-valuemax": goal!, "aria-valuenow": Math.min(value!, goal!),
  "aria-valuetext": `${least ? "mindestens " : ""}${number} von ${format(goal!)} ${unit}`,
});

/** Balken zum Ziel. Darüber bleibt er voll, die Zahl daneben stimmt. */
export const Bar = ({ name, reading }: { name: string; reading: Reading }) => (reading.share === null ? null : (
  <div className={styles.bar} {...meter(name, reading)}><span style={{ transform: `scaleX(${Math.min(reading.share, 1)})` }} /></div>
));

/** „1.240 / 2.100 kcal“, ohne Ziel nur der Wert. */
export const Figure = ({ reading: { number, goal, unit, least } }: { reading: Reading }) => (number === null ? <>{unit === "kcal" && "kcal: "}keine Angabe</> : (
  <>{least && <small>mindestens </small>}<strong>{number}</strong><small>{goal === null ? ` ${unit}` : ` / ${format(goal)} ${unit}`}</small></>
));

/** Summe zum Ziel mit Name, Zahl und Balken, für die Startseite. */
export function Total({ name, unit, total, goal, look }: { name: string; unit: string; total: DayTotal; goal: number | null; look: Look }) {
  const reading = read(total, goal, unit);
  const { number, least, note } = reading;
  return (
    <div className={styles.total} data-look={look} role="group" aria-label={name}>
      <span className={styles.totalName}>{name}</span>
      <span className={styles.totalValue}>
        {number === null ? "keine Angabe" : <>{least && <small>mindestens </small>}<strong>{number}</strong><small>{goal === null ? ` ${unit}` : ` von ${format(goal)} ${unit}`}</small></>}
      </span>
      <Bar name={name} reading={reading} />
      {note && <span className={styles.totalNote}>{note}</span>}
    </div>
  );
}
