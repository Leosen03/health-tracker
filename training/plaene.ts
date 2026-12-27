import { isId } from "../tagebuch/eintrag";
import { stepsOf } from "./ablauf";
import type { PlanItem, Program } from "./programme";
import { exerciseOf } from "./uebungen";

/** Ein selbst zusammengestellter Plan. */
export type PlanDay = { name: string; items: PlanItem[] };
export type Plan = { id: string; name: string; days: PlanDay[] };

export const MAX_PLANS = 20, MAX_DAYS = 7, MAX_ITEMS = 20, NAME = 40;
export const limits = { sets: [1, 10], reps: [1, 100], seconds: [5, 3600], rest: [0, 600] } as const;
/** So viele Sätze passen in ein gespeichertes Training. Mit mehr ginge es am Ende verloren. */
const MAX_STEPS = 100;

const isWhole = (value: unknown, [low, high]: readonly [number, number]): value is number => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;
const nameOf = (value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "").trim() : "");

export function parseItem(input: unknown): PlanItem | null {
  const { exercise, sets, from, to, rest, finish } = (input ?? {}) as Partial<PlanItem>;
  const known = typeof exercise === "string" ? exerciseOf(exercise) : undefined;
  if (!known || !isWhole(sets, limits.sets) || !isWhole(rest, limits.rest)) return null;
  const range = known.timed ? limits.seconds : limits.reps;
  if (!isWhole(from, range) || !isWhole(to, range) || from > to) return null;
  return { exercise: known.key, sets, from, to, rest, ...(finish === true && { finish }) };
}

type Failed = { error: string; /** Nummer des Tages, den es betrifft. */ day?: number };
/** Prüft, was der Browser schickt. Danach gilt der Plan als sauber. */
export function parsePlan(input: unknown): { plan: Plan } | Failed {
  const { id, name, days } = (typeof input === "object" && input !== null ? input : {}) as Partial<Plan>;
  if (!isId(id) || !Array.isArray(days)) return { error: "Dieser Plan lässt sich nicht speichern." };
  const title = nameOf(name);
  if (!title || title.length > NAME) return { error: `Gib dem Plan einen Namen mit höchstens ${NAME} Zeichen.` };
  if (days.length < 1 || days.length > MAX_DAYS) return { error: `Ein Plan hat 1 bis ${MAX_DAYS} Trainings.` };
  const clean: PlanDay[] = [];
  for (const [day, one] of (days as unknown[]).entries()) {
    const { name: given, items } = (one ?? {}) as Partial<PlanDay>;
    const own = nameOf(given);
    if (!own || own.length > NAME) return { error: `Gib jedem Training einen Namen mit höchstens ${NAME} Zeichen.`, day };
    if (!Array.isArray(items) || !items.length) return { error: `„${own}“ hat noch keine Übung.`, day };
    if (items.length > MAX_ITEMS) return { error: `„${own}“ hat mehr als ${MAX_ITEMS} Übungen.`, day };
    const parsed = items.map(parseItem);
    if (parsed.includes(null)) return { error: `In „${own}“ stimmt eine Angabe nicht.`, day };
    const good = parsed as PlanItem[];
    if (new Set(good.map(({ exercise }) => exercise)).size < good.length) return { error: `In „${own}“ kommt eine Übung doppelt vor.`, day };
    if (stepsOf(good).length > MAX_STEPS) return { error: `„${own}“ hat mehr als ${MAX_STEPS} Sätze.`, day };
    clean.push({ name: own, items: good });
  }
  return { plan: { id, name: title, days: clean } };
}

/** Eigene Pläne laufen durch dieselben Seiten wie die fertigen Programme. */
export const toProgram = ({ id, name, days }: Plan): Program => ({
  key: id, name, place: "Dein Plan", own: true,
  about: days.length === 1 ? "Ein Training, das du selbst zusammengestellt hast." : `${days.length} Trainings im Wechsel, von dir zusammengestellt.`,
  progress: "Schaffst du in jedem Satz die obere Zahl, schlägt die App beim nächsten Mal mehr Gewicht vor.",
  days: days.map((day) => ({ ...day, weekday: "" })),
});

/** Startwerte für eine neue Übung im Plan. Keine Empfehlung, nur ein Anfang. */
export function newItem(exercise: string): PlanItem {
  const { timed, group } = exerciseOf(exercise)!;
  if (group === "cardio") return { exercise, sets: 1, from: 1200, to: 1200, rest: 0 };
  if (group) return { exercise, sets: 1, from: 45, to: 45, rest: 0 };
  return timed ? { exercise, sets: 3, from: 30, to: 45, rest: 60 } : { exercise, sets: 3, from: 8, to: 12, rest: 90 };
}

/** Reihenfolge im Training: Aufwärmen, Kraft, Ausdauer, Dehnen. */
const rank = ({ exercise, finish }: PlanItem) => (finish ? 2 : { warmup: 0, none: 1, cardio: 2, stretch: 3 }[exerciseOf(exercise)?.group ?? "none"]);
/** Setzt eine Übung ans Ende ihres Teils, das Dehnen bleibt also hinten. */
export function addItem(items: PlanItem[], exercise: string): PlanItem[] {
  const item = newItem(exercise);
  return items.toSpliced(items.findLastIndex((other) => rank(other) <= rank(item)) + 1, 0, item);
}

/** Ein angefangener Plan vom Gerät. Er darf noch unfertig sein, aber keine falschen Übungen enthalten. */
export function parseDraft(input: unknown): Plan | null {
  const { id, name, days } = (input ?? {}) as Partial<Plan>;
  if (!isId(id) || typeof name !== "string" || !Array.isArray(days) || !days.length || days.length > MAX_DAYS) return null;
  return { id, name, days: days.map((day) => ({ name: String(day?.name ?? ""), items: (Array.isArray(day?.items) ? day.items : []).map(parseItem).filter((item): item is PlanItem => item !== null) })) };
}
