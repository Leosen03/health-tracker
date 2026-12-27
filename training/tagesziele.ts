import { type DayValue, shiftDay } from "../heute/rechnen";
import { type Body, restingRate } from "./kalorien";
import { type Goal, isGoal } from "./ziel";

/** Alltag ohne Training, als Vielfaches des Ruheumsatzes. Werte nach den Richtwerten der DGE (PAL). */
export const activities = {
  sitting: { name: "Viel sitzen", factor: 1.4 },
  mixed: { name: "Mal sitzen, mal gehen", factor: 1.6 },
  standing: { name: "Viel auf den Beinen", factor: 1.8 },
} as const;
export type Activity = keyof typeof activities;
export type Level = "new" | "used";

/** Eiweiß in g je kg Körpergewicht. */
const PROTEIN: Record<Goal, number> = { lose: 2, build: 1.8, keep: 1.6 };
const FAT = 0.9;
const LEAST = 1500;

const bmi = (weight: number, height: number) => weight / (height / 100) ** 2;
const to = (step: number, value: number) => Math.round(value / step) * step;

export type Targets = {
  kcal: number; protein: number; fat: number; carbohydrates: number;
  /** Geschätzter Verbrauch am Tag, samt Training im Wochenschnitt. */
  spent: number;
  /** Unterschied zum Verbrauch, negativ heißt weniger essen. */
  change: number;
  /** Warum die App trotz „Abnehmen“ kein oder kaum ein Defizit rechnet. */
  held?: "young" | "light" | "least";
};

/**
 * Tagesziele, geschätzt aus Körperdaten, Alltag und Plan. `training` ist der Verbrauch durchs Training in kcal je Tag, im Wochenschnitt.
 * Ohne Größe und Alter gibt es keine: Allein aus dem Gewicht läge der Wert schnell tausend Kalorien daneben.
 * Beim Abnehmen fehlt ein Fünftel, höchstens 500 kcal, und es bleiben mindestens der Ruheumsatz und 1500 kcal. Beim Aufbau kommt ein Zehntel dazu, höchstens 300 kcal.
 */
export function dailyTargets({ body, goal, activity, training }: { body: Body; goal: Goal; activity: Activity; training: number }): Targets | null {
  const { weight, height, age } = body;
  if (!height || !age) return null;
  const rest = restingRate(body) * 1440;
  const spent = rest * activities[activity].factor + training;
  const held = goal !== "lose" ? undefined : age < 18 ? "young" as const : bmi(weight, height) < 20 ? "light" as const : undefined;
  const wanted = goal === "build" ? spent + Math.min(spent * 0.1, 300) : goal === "lose" && !held ? Math.min(Math.max(spent - Math.min(spent * 0.2, 500), rest, LEAST), spent) : spent;
  // Beim Abnehmen aufgerundet, damit die Grenzen auch nach dem Runden gelten.
  const kcal = Math.max(goal === "lose" ? Math.ceil(wanted / 50) * 50 : to(50, wanted), LEAST);
  // Bei hohem Gewicht zählt nicht jedes Kilo, sonst bliebe für Kohlenhydrate nichts übrig.
  const lean = Math.min(weight, 27.5 * (height / 100) ** 2);
  const protein = to(5, lean * PROTEIN[goal]), fat = to(5, lean * FAT);
  return { kcal, protein, fat, carbohydrates: to(5, (kcal - protein * 4 - fat * 9) / 4), spent, change: kcal - spent, ...(held ? { held } : goal === "lose" && kcal > spent - 100 && { held: "least" }) };
}

const STEPS: Record<Goal, number> = { lose: 10000, build: 7500, keep: 8000 };
/** Schrittziel: 1500 über dem eigenen Schnitt, bis zum Richtwert. Wer schon mehr geht, behält es bei. */
export function stepGoal(goal: Goal, average: number | null) {
  const guide = STEPS[goal];
  if (average === null) return guide;
  return average >= guide ? Math.floor(average / 500) * 500 : Math.max(Math.min(to(500, average + 1500), guide), 4000);
}

export type Runs = { count: number; minutes: number; /** Vorschlag für Wochentage ohne Krafttraining. */ days: number[] };
/** Lockere Läufe zum Plan dazu, möglichst an freien Tagen. */
export function runsFor(goal: Goal, level: Level, wanted: boolean, strength: number[]): Runs | null {
  if (!wanted) return null;
  const count = goal === "build" ? 1 : 2;
  const free = [0, 1, 2, 3, 4, 5, 6].filter((day) => !strength.includes(day));
  // Zwei Läufe liegen möglichst weit auseinander, höchstens aber vier Tage.
  const pairs = free.flatMap((a) => free.filter((b) => b > a).map((b) => [a, b])).sort(([a, b], [c, d]) => Math.min(d! - c!, 4) - Math.min(b! - a!, 4));
  return { count, minutes: level === "new" ? 20 : 30, days: count === 1 ? free.slice(0, 1) : pairs[0] ?? free };
}

export type TrainingGoals = { goal: Goal; steps: number | null; runs: number | null; runMinutes: number | null };
/** Prüft, was der Browser schickt. Dieselben Grenzen hat die Tabelle. */
export function parseTrainingGoals(input: unknown): TrainingGoals | null {
  const { goal, steps, runs, runMinutes } = (input ?? {}) as Partial<TrainingGoals>;
  const fits = (value: unknown, low: number, high: number): value is number | null => value === null || (Number.isInteger(value) && (value as number) >= low && (value as number) <= high);
  if (!isGoal(goal) || !fits(steps, 1000, 50_000) || !fits(runs, 1, 7) || !fits(runMinutes, 5, 180) || (runs === null) !== (runMinutes === null)) return null;
  return { goal, steps, runs, runMinutes };
}

const FEWEST = 5;
/** Schnitt der letzten 14 vollen Tage. Der heutige zählt nicht, er ist noch nicht vorbei. Aus weniger als fünf Tagen gibt es keinen. */
export function averageSteps(steps: DayValue[], today: string) {
  const known = steps.filter(({ day }) => day < today && day >= shiftDay(today, -14));
  return known.length < FEWEST ? null : known.reduce((sum, { value }) => sum + value, 0) / known.length;
}
