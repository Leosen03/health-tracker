import styles from "./uebersicht.module.css";

export const count = (value: number, one: string, many: string) => `${value.toLocaleString("de-DE")} ${value === 1 ? one : many}`;

/** „34:10“ oder ab einer Stunde „1:04:10“. */
export function clock(seconds: number) {
  const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = (value: number) => String(value).padStart(2, "0");
  return hours ? `${hours.toLocaleString("de-DE")}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}

/** Dieselbe Zeit in Worten. „1:04:10“ klänge vorgelesen wie eine Uhrzeit. */
export function spoken(seconds: number) {
  const parts = [[Math.floor(seconds / 3600), "Stunde"], [Math.floor(seconds / 60) % 60, "Minute"], [seconds % 60, "Sekunde"]] as const;
  return parts.filter(([value]) => value).map(([value, unit]) => count(value, unit, `${unit}n`)).join(", ") || "0 Minuten";
}

/** Der Tag am Ort des Trainings, auch nach Mitternacht oder auf Reisen. Das Jahr steht nur da, wenn es nicht das laufende ist. */
export function dayText({ startedAt, timeZone }: { startedAt: string; timeZone: string }, weekday?: "short" | "long") {
  const [day, now] = [new Date(startedAt), new Date()];
  const year = (date: Date) => date.toLocaleDateString("en-CA", { year: "numeric", timeZone });
  return new Intl.DateTimeFormat("de-DE", { weekday, day: "numeric", month: "long", ...(year(day) !== year(now) && { year: "numeric" }), timeZone }).format(day);
}

/** „6,2“: höchstens zwei Stellen, wie auf der Uhr. */
export const kilometres = (meters: number) => (meters / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
/** Minuten je Kilometer, „5:31“. */
export const pace = (meters: number, seconds: number) => clock(Math.round(seconds / (meters / 1000)));

export type Fact = { label: string; value: string; /** Steht für Vorleseprogramme statt `value` da. */ said?: string };

/** Ein paar Zahlen nebeneinander, die Beschriftung darunter. */
export const Facts = ({ facts }: { facts: Fact[] }) => (
  <dl className={styles.facts}>
    {facts.map(({ label, value, said }) => <div key={label}><dt>{label}</dt><dd><Said said={said}>{value}</Said></dd></div>)}
  </dl>
);

export const Said = ({ said, children }: { said?: string; children: string }) => (said ? <><span aria-hidden="true">{children}</span><span className={styles.hidden}>{said}</span></> : children);
