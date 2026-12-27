import type { IconName } from "../ui/symbole";

/** Woraus sich jede Person ihr „Heute“ zusammenstellt. Die Namen links stehen in der Datenbank und ändern sich nicht. */
export const blocks = {
  report: { name: "Morgen und Abend", detail: "Dein Bericht über die Nacht, abends dein Rückblick.", icon: "sun", color: "#b35c00" },
  training: { name: "Training heute", detail: "Was heute dransteht, mit Muskelfigur, Dauer und Kalorien.", icon: "dumbbell", color: "#bf4009" },
  food: { name: "Gegessen", detail: "Kalorien, Eiweiß, Fett, Kohlenhydrate und Wasser von heute.", icon: "fork", color: "#1a7a37" },
  recovery: { name: "Erholung", detail: "Wie erholt du bist, aus Schlaf, Ruhepuls und HRV.", icon: "heart", color: "#0b7a68" },
  hints: { name: "Auffälligkeiten", detail: "Nur wenn ein Wert deutlich anders ist als sonst.", icon: "warning", color: "#9a4b00" },
  habits: { name: "Gewohnheiten", detail: "Zum Abhaken.", icon: "check", color: "#4745b8" },
  values: { name: "Werte der Uhr", detail: "Schlaf, Ruhepuls, HRV und Schritte.", icon: "pulse", color: "#b3001b" },
  week: { name: "Trainingswoche", detail: "Trainings, Läufe und die letzten 30 Tage.", icon: "chart", color: "#6b3fa0" },
  weight: { name: "Körpergewicht", detail: "Verlauf der letzten 30 Tage.", icon: "scale", color: "#1c6ea4" },
  transfer: { name: "Übertragung", detail: "Wann zuletzt Werte von deiner Uhr kamen.", icon: "sync", color: "#5c5c61" },
} satisfies Record<string, { name: string; detail: string; icon: IconName; color: string }>;
export type Block = keyof typeof blocks;
export const allBlocks = Object.keys(blocks) as Block[];

/** So sieht „Heute“ aus, solange niemand etwas ändert. */
export const usualHome: Block[] = ["report", "recovery", "hints", "habits", "values", "transfer"];

/** Was gespeichert ist. Bausteine, die es nicht mehr gibt, und Doppelte fallen weg. Ohne Auswahl gilt die übliche Seite, eine leere bleibt leer. */
export const readHome = (value: unknown): Block[] =>
  Array.isArray(value) ? [...new Set(value)].filter((one): one is Block => typeof one === "string" && Object.hasOwn(blocks, one)) : usualHome;

/** Prüft, was der Browser schickt. `null` heißt: zurück zur üblichen Seite. */
export function parseHome(value: unknown): Block[] | null | undefined {
  if (value === null) return null;
  return Array.isArray(value) && value.length <= allBlocks.length && readHome(value).length === value.length ? readHome(value) : undefined;
}

/** `order` sind alle Bausteine, wie die Liste zum Anpassen sie zeigt. Wer einen aus- und wieder anschaltet, findet ihn am alten Platz. */
export const toggleBlock = (order: Block[], home: Block[], block: Block) => order.filter((one) => home.includes(one) !== (one === block));
/** Übernimmt eine neue Reihenfolge der gezeigten. Die ausgeschalteten bleiben, wo sie sind. */
export const arrange = (order: Block[], home: Block[]) => { const queue = [...home]; return order.map((one) => (home.includes(one) ? queue.shift()! : one)); };
export const withRest = (home: Block[]) => [...home, ...allBlocks.filter((one) => !home.includes(one))];
export function moveBlock(home: Block[], block: Block, by: 1 | -1): Block[] {
  const index = home.indexOf(block), other = home[index + by];
  return index < 0 || !other ? home : home.with(index, other).with(index + by, block);
}
