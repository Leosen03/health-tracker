import { type DoneSet, MAX_WEIGHT, type Workout } from "./eingabe";
import type { PlanItem } from "./programme";
import { isReady, isWeighted, kilos } from "./saetze";
import { exerciseOf } from "./uebungen";

/** Geschätztes Maximum für eine Wiederholung nach Epley. Ohne Wiederholung gibt es keins. */
export const oneRep = (weight: number, reps: number) => (reps < 1 ? null : reps === 1 ? weight : weight * (1 + reps / 30));
/** Dieselbe Formel rückwärts: so viele ganze Wiederholungen gibt das Maximum mit diesem Gewicht her. */
const repsWith = (most: number, weight: number) => Math.floor(30 * (most / weight - 1) + 1e-9);

/**
 * Was beim nächsten Mal dran ist.
 * `raise` mehr Gewicht, `reps` gleiches Gewicht und mehr Wiederholungen, `hold` noch einmal genauso, `lower` leichter, `restart` nach langer Pause, `variant` schwerere Übung, `start` noch ohne Grundlage.
 */
export type Advice = { kind: "raise" | "reps" | "hold" | "lower" | "restart" | "variant" | "start"; weight?: number; /** Unterschied zum letzten Mal in kg. */ change?: number; reps?: number; why: string;
  /** Verglichen wurde nicht mit dem letzten Training, sondern mit dem letzten im selben Bereich. */ similar?: true };

/** So lange darf eine Übung ruhen, bevor der Einstieg leichter wird. */
const BREAK = 21 * 86_400_000;
/** Wiederholungen über dem Ziel, bevor auch ein großer Schritt sein darf. */
const EXTRA = 5;

/** Der kleinste übliche Schritt in kg. Kurzhanteln gibt es unten feiner gestuft. */
const stepOf = (exercise: string, weight: number) => {
  const { equipment } = exerciseOf(exercise)!;
  return equipment === "kettlebell" ? 4 : equipment === "dumbbell" ? (weight < 10 ? 1 : 2) : 2.5;
};
const rounded = (weight: number) => Math.round(weight * 100) / 100;

/** Arbeitsgewicht eines Trainings: das schwerste, das mindestens die Hälfte der Sätze erreicht hat. Leichtere Sätze davor zählen als Aufwärmen. */
function sessionOf(sets: DoneSet[]) {
  const weights = sets.flatMap(({ weight }) => weight ?? []).sort((a, b) => b - a);
  const weight = weights.length === sets.length ? weights[Math.ceil(sets.length / 2) - 1]! : null;
  const reps = sets.filter((set) => weight === null || set.weight! >= weight).map((set) => set.reps ?? 0);
  return { sets, weight, reps, least: Math.min(...reps), best: Math.max(...reps) };
}
type Past = ReturnType<typeof sessionOf> & { at: number };
const maximum = ({ weight, least }: Past) => (weight && oneRep(weight, least)) || 0;
/** Wiederholungen der ersten Sätze. So lassen sich auch Trainings mit verschieden vielen Sätzen vergleichen. */
const sum = ({ reps }: Past, count: number) => reps.slice(0, count).reduce((total, one) => total + one, 0);
/** So viele Wiederholungen unter dem Ziel sind noch ein schwacher Tag. Darunter war das Gewicht für andere Wiederholungen gedacht. */
const SLACK = 2;

/** Womit verglichen wird, das neueste zuerst. Wechseln sich schwere und leichte Tage ab, zählt der gleiche Bereich. */
function comparable(all: Past[], { from, to }: PlanItem) {
  const near = ({ best, least }: Past) => best >= from - SLACK && least <= to + EXTRA;
  const newest = all[0]!;
  if (near(newest)) return { past: all.filter(near), similar: false };
  // Leichter mit vielen Wiederholungen oder schwerer mit wenigen, aber ähnlich stark. Sonst war es nur ein zu schwerer Versuch.
  const similar = newest.weight !== null && all.some((other) => near(other) && other.weight !== null &&
    (newest.least > to ? other.weight > newest.weight! : newest.weight! > other.weight && maximum(newest) >= maximum(other) * 0.9));
  return { past: similar ? all.filter(near) : all, similar };
}

/**
 * Doppelte Progression: erst mehr Wiederholungen bis zur oberen Zahl, dann mehr Gewicht.
 * Wie viel mehr und wie viele Wiederholungen damit, folgt aus dem geschätzten Maximum des schwächsten Satzes.
 * Höchstens zehn Prozent mehr auf einmal, wie es das American College of Sports Medicine 2009 empfiehlt (2 bis 10 Prozent).
 */
export function adviceFor(workouts: Workout[], item: PlanItem, now: Date): Advice | null {
  const exercise = exerciseOf(item.exercise);
  if (!exercise || exercise.timed) return null;
  const all = workouts
    .map(({ startedAt, sets }) => ({ at: Date.parse(startedAt), sets: sets.filter((set) => set.exercise === item.exercise) }))
    .filter(({ sets }) => sets.length).sort((a, b) => b.at - a.at).slice(0, 6).map(({ at, sets }): Past => ({ at, ...sessionOf(sets) }));
  if (!all.length) return { kind: "start", why: isWeighted(item.exercise) ? `Nimm ein Gewicht, mit dem du ${item.to} saubere Wiederholungen schaffst. Ab dann rechnet die App mit.` : `Schaff saubere ${item.from} bis ${item.to} Wiederholungen je Satz.` };
  const { past, similar } = comparable(all, item);
  const advice = nextStep(past, item, now.getTime() - all[0]!.at > BREAK);
  return similar ? { ...advice, similar, why: `${advice.why} Verglichen mit deinem letzten Training in diesem Bereich.` } : advice;
}

function nextStep(past: Past[], item: PlanItem, rested: boolean): Advice {
  const { from, to } = item;
  const exercise = exerciseOf(item.exercise)!;
  const last = past[0]!;
  const ready = isReady(last.sets, item);

  if (!isWeighted(item.exercise)) {
    const harder = exercise.harder && exerciseOf(exercise.harder);
    if (ready && harder) return { kind: "variant", why: `Alle Sätze bei ${to} oder mehr. Nächste Stufe: ${harder.name}.` };
    return { kind: "reps", reps: last.least + 1, why: `Zuletzt waren es mindestens ${last.least} je Satz.` };
  }
  if (last.weight === null || last.weight === 0) return { kind: "start", why: "Trag beim nächsten Training das Gewicht ein. Dann rechnet die App mit." };

  const weight = last.weight;
  const step = stepOf(item.exercise, weight);
  /** Etwa zehn Prozent leichter, aber nie auf null. */
  const lighter = rounded(weight - Math.max(Math.floor((weight * 0.1) / step), 1) * step);
  /** Was mit dem leichteren Gewicht drin ist, aber innerhalb des Bereichs. */
  const within = (next: number) => Math.min(Math.max(repsWith(oneRep(weight, last.least) ?? 0, next), from), to);
  // Nach langer Pause zählt die alte Rechnung nicht mehr, dann reicht die untere Zahl.
  const down = (kind: "lower" | "restart", why: string): Advice =>
    lighter > 0 ? { kind, weight: lighter, change: rounded(lighter - weight), reps: kind === "restart" ? from : within(lighter), why } : { kind: "hold", weight, reps: from, why: "Leichter geht es kaum. Bleib dabei und werde sauberer." };

  if (rested) return down("restart", "Die letzte Einheit ist über drei Wochen her. Steig leichter wieder ein.");

  if (last.best < from - SLACK && last.least > 0) {
    const cuts = Math.max(Math.ceil((weight - oneRep(weight, last.least)! / (1 + from / 30)) / step), 1);
    const next = rounded(weight - cuts * step);
    if (next > 0) return { kind: "lower", weight: next, change: rounded(next - weight), reps: within(next), why: `Für ${from} Wiederholungen ist ${kilos(weight)} rechnerisch zu schwer.` };
  }

  if (ready) {
    const most = oneRep(weight, last.least)!;
    // So schwer, dass die untere Zahl zu schaffen sein sollte. Mindestens ein Schritt, höchstens zehn Prozent.
    const wanted = Math.floor((most / (1 + from / 30) - weight) / step);
    const change = Math.max(Math.min(wanted, Math.floor((weight * 0.1) / step)), 1) * step;
    const next = rounded(Math.min(weight + change, weight + Math.floor((MAX_WEIGHT - weight) / step) * step));
    if (next <= weight) return { kind: "reps", weight, reps: last.least + 1, why: `Mehr als ${kilos(MAX_WEIGHT)} lässt sich nicht eintragen. Sammle weiter Wiederholungen.` };
    // Mit so vielen Wiederholungen reicht es nach dem Schritt noch bis kurz unter die untere Zahl.
    const needed = Math.min(Math.ceil(30 * ((next / weight) * (1 + (from - 1) / 30) - 1)), to + EXTRA);
    if (last.least < needed) return { kind: "reps", weight, reps: needed, why: `${kilos(next)} wären noch ein zu großer Sprung. Sammle erst Wiederholungen.` };
    const possible = repsWith(most, next);
    // Bei ganz leichten Gewichten ist schon der kleinste Schritt so groß, dass die Formel nichts Brauchbares mehr hergibt.
    if (possible < from - 1) return { kind: "raise", weight: next, change: rounded(next - weight), reps: Math.max(possible, Math.ceil(from / 2)), why: `Zuletzt ${last.least} Wiederholungen in jedem Satz. Der nächste Schritt ist groß, am Anfang gehen deshalb weniger.` };
    const reps = Math.min(possible, to);
    return { kind: "raise", weight: next, change: rounded(next - weight), reps, why: `Zuletzt jeder Satz mit mindestens ${last.least} Wiederholungen bei ${kilos(weight)}. Rechnerisch sind damit ${reps} mit ${kilos(next)} drin.` };
  }

  const same = past.slice(0, 3).filter((session) => session.weight === weight);
  if (last.least < from) {
    if (same.length > 1 && past[1]!.weight === weight && past[1]!.least < from) return down("lower", `Zweimal unter ${from} Wiederholungen. Geh einen Schritt zurück und bau neu auf.`);
    return { kind: "hold", weight, reps: from, why: `Noch nicht jeder Satz hat ${from} Wiederholungen.` };
  }
  if (last.sets.length < item.sets) return { kind: "hold", weight, reps: Math.min(last.least, to), why: `Zuletzt fehlten Sätze. Schaff erst alle ${item.sets}.` };
  const shared = Math.min(last.reps.length, past[2]?.reps.length ?? 0);
  if (same.length === 3 && sum(last, shared) <= sum(past[2]!, shared)) return down("lower", "Drei Trainings ohne Fortschritt. Geh kurz zurück, dann mit frischer Kraft darüber hinaus.");
  return { kind: "reps", weight, reps: Math.min(last.least + 1, to), why: `Schaffst du in jedem Satz ${to}, geht es mit dem Gewicht hoch.` };
}

/** Gewicht und darunter Sätze mal Wiederholungen, für Kacheln und die Seite der Übung. */
export function adviceLines(advice: Advice, { exercise, sets, from, to }: PlanItem): string[] {
  const { kind, weight, reps } = advice;
  if (kind === "variant") return [adviceText(advice)];
  const first = kind === "reps" || kind === "hold" ? weight !== undefined && kilos(weight) : adviceText(advice);
  const amount = reps ?? (from === to ? from : `${from}–${to}`);
  return [...(first ? [first] : []), `${sets > 1 ? `${sets} × ` : ""}${amount} Wdh.${exerciseOf(exercise)!.sides ? " je Seite" : ""}`];
}

/** Kurz für Listen und das laufende Training. Dort stehen die Sätze schon daneben. */
export function adviceText({ kind, weight, change, reps }: Advice) {
  if (kind === "raise") return `${kilos(weight!)}, ${kilos(change!)} mehr`;
  if (kind === "lower" || kind === "restart") return `${kilos(weight!)}, ${kilos(-change!)} weniger`;
  if (kind === "variant") return "Schwerere Variante";
  if (kind === "start") return "Startgewicht finden";
  return `${weight === undefined ? "" : `${kilos(weight)}, `}${reps} Wdh. je Satz`;
}
