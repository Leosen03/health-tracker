/** Die Kugel auf „Heute“: Jeder Bereich, in dem heute etwas steht, ist ein Funke. Alles entsteht aus vorhandenen Einträgen, gespeichert wird nichts. */
import { shiftDay } from "./rechnen";

export const sparks = ["diary", "food", "water", "habit", "move", "weight"] as const;
export type Spark = (typeof sparks)[number];
export const sparkNames: Record<Spark, string> = { diary: "Tagebuch", food: "Essen", water: "Wasser", habit: "Gewohnheit", move: "Training", weight: "Gewicht" };
/** Welche Funken es an welchem Tag gab. */
export type Days = Map<string, Set<Spark>>;

/** So viele Funken machen einen Tag voll. Drei von sechs, damit weder Training noch Wiegen jeden Tag nötig ist. */
export const FULL = 3;
/** Ein Pausentag ist frei, der nächste erst wieder nach so vielen Tagen. */
const WEEK = 7;
/** So weit zurück lädt die App. Länger kann sie eine Serie nicht zählen. */
export const SPAN = 120;
const goals = [3, 7, 14, 30, 60, 100];

export function addSpark(days: Days, day: string, spark: Spark) {
  const known = days.get(day);
  if (known) known.add(spark);
  else days.set(day, new Set([spark]));
}

const isFull = (days: Days, day: string) => (days.get(day)?.size ?? 0) >= FULL;

export type Streak = {
  count: number;
  /** Die Serie reicht über die geladenen Tage hinaus, `count` ist dann das Mindeste. */
  more: boolean;
  /** Ab diesem Tag ist wieder ein Pausentag frei. `null`, wenn er es schon ist. */
  pauseFrom: string | null;
};
/** Volle Tage in Folge. Ein einzelner Pausentag pro Woche reißt die Serie nicht, zählt aber auch nicht mit. Heute darf noch offen sein. */
export function streakOf(days: Days, today: string): Streak {
  let count = 0;
  let sincePause = WEEK;
  let lastPause: string | null = null;
  let ago = isFull(days, today) ? 0 : 1;
  for (; ago < SPAN; ago++) {
    const day = shiftDay(today, -ago);
    if (isFull(days, day)) {
      count++;
      sincePause++;
    } else if (sincePause >= WEEK && isFull(days, shiftDay(day, -1))) {
      sincePause = 1;
      lastPause ??= day;
    } else break;
  }
  const free = lastPause && shiftDay(lastPause, WEEK);
  return { count, more: ago === SPAN, pauseFrom: free && free > today ? free : null };
}

export const isGoal = (streak: number) => goals.includes(streak);
/** Das nächste Ziel der Serie. Nach dem letzten gibt es keins mehr. */
export function goalOf(streak: number): { at: number; missing: number } | null {
  const at = goals.find((goal) => goal > streak);
  return at ? { at, missing: at - streak } : null;
}

/** Die letzten sieben Tage, heute zuletzt. */
export const beadsOf = (days: Days, today: string) =>
  Array.from({ length: WEEK }, (_, index) => {
    const day = shiftDay(today, index + 1 - WEEK);
    return { day, found: sparks.filter((spark) => days.get(day)?.has(spark)), full: isFull(days, day) };
  });

/** Was als Nächstes vorgeschlagen wird. Ohne angelegte Gewohnheit gibt es keine abzuhaken. */
export const nextOf = (found: Set<Spark>, hasHabits: boolean): Spark | null =>
  (["diary", "water", "food", "habit", "move", "weight"] as const).find((spark) => !found.has(spark) && (spark !== "habit" || hasHabits)) ?? null;
