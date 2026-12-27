import type { Muscle } from "./muskeln";
import type { Equipment, Exercise } from "./uebungen";

/**
 * Eine eigene Übung trägt in ihrem Schlüssel alles, womit die App rechnet: Gerät, Zählweise und Muskeln.
 * So bleiben Pläne und alte Trainings ohne Nachschlagen richtig, auch ohne Netz und wenn die Übung entfernt ist.
 * Den Namen kennt nur die Tabelle, siehe namen.tsx. Aufbau: „eigen-<Kennung>-<Gerät><Zählweise>-<Hauptmuskeln>-<helfende Muskeln>“.
 */
export type Own = { key: string; name: string; /** Aus der Liste genommen, steht aber noch in Plänen oder Trainings. */ hidden: boolean };
export const kinds = { reps: "Wiederholungen", time: "Zeit", cardio: "Ausdauer" } as const;
export type Kind = keyof typeof kinds;
export type OwnShape = { equipment: Equipment; kind: Kind; /** Erst die eine, dann die andere Seite. */ sides: boolean; main: Muscle[]; support: Muscle[] };

export const MAX_OWN = 200, OWN_NAME = 40;
/** Steht da, solange der Name nicht zu laden ist. */
export const NAMELESS = "Eigene Übung";

// Diese Buchstaben stehen in gespeicherten Trainings. Neue kommen dazu, vorhandene ändern sich nie.
const tools: Record<Equipment, string> = { body: "a", barbell: "b", dumbbell: "c", machine: "d", cable: "e", frame: "f", kettlebell: "g", cardio: "h" };
const parts: Record<Muscle, string> = {
  chest: "a", shoulders: "b", rearShoulders: "c", traps: "d", lats: "e", lowerBack: "f", biceps: "g", triceps: "h",
  forearms: "i", abs: "j", obliques: "k", glutes: "l", quads: "m", hamstrings: "n", adductors: "o", calves: "p",
};
/** Zählweise, und dieselbe je Seite. */
const ways: Record<Kind, [string, string]> = { reps: ["r", "s"], time: ["t", "u"], cardio: ["c", "c"] };

const flip = <Key extends string>(record: Record<Key, string>) => new Map((Object.entries(record) as [Key, string][]).map(([key, code]) => [code, key]));
const [toolOf, partOf] = [flip(tools), flip(parts)];
const FORM = /^eigen-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-([a-h])([rstuc])-([a-p]+)-([a-p]*)$/;

export const isOwn = (key: string) => key.startsWith("eigen-");

export const keyFor = (id: string, { equipment, kind, sides, main, support }: OwnShape) =>
  `eigen-${id}-${tools[equipment]}${ways[kind][sides ? 1 : 0]}-${[main, support].map((list) => list.map((muscle) => parts[muscle]).sort().join("")).join("-")}`;

/** Liest eine eigene Übung aus ihrem Schlüssel. Steht dort Unsinn, gibt es sie nicht. */
export function readOwn(key: string): Exercise | undefined {
  const [, tool, way, first, second] = FORM.exec(key) ?? [];
  if (!tool || new Set(first! + second!).size < first!.length + second!.length) return undefined;
  const muscles = (codes: string) => [...codes].map((code) => partOf.get(code)!);
  return {
    key, name: NAMELESS, equipment: toolOf.get(tool)!, main: muscles(first!), support: muscles(second!), how: "",
    ...(way !== "r" && way !== "s" && { timed: true }), ...((way === "s" || way === "u") && { sides: true }), ...(way === "c" && { group: "cardio" }),
  };
}

/** Prüft, was der Browser schickt. Dieselben Grenzen hat die Tabelle. */
export function parseOwn(input: unknown): { key: string; name: string } | { error: string } {
  const { key, name } = (typeof input === "object" && input !== null ? input : {}) as Partial<Own>;
  if (typeof key !== "string" || !readOwn(key)) return { error: "Diese Übung lässt sich nicht speichern." };
  const clean = typeof name === "string" ? name.replaceAll("\0", "").trim() : "";
  return clean && clean.length <= OWN_NAME ? { key, name: clean } : { error: `Gib der Übung einen Namen mit höchstens ${OWN_NAME} Zeichen.` };
}
