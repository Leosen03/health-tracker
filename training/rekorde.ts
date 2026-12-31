import type { DoneSet } from "./eingabe";
import { type Progress, measureOf } from "./fortschritt";
import { oneRep } from "./steigerung";
import { exerciseOf } from "./uebungen";

/** Der beste Satz einer Übung. Bei Gewichten zählt das geschätzte Maximum, sonst Wiederholungen oder Sekunden. */
export type Top = Pick<DoneSet, "weight" | "reps" | "seconds"> & { value: number };
export type Best = { exercise: string; top: Top; /** Der beste Wert davor. Beim ersten Mal gibt es keinen. */ before: number | null };
export type RecordOf = Best & { day: string };

export function topOf(exercise: string, sets: DoneSet[]): Top | null {
  const known = exerciseOf(exercise);
  // Aufwärmen, Dehnen und Ausdauer zählen nicht zur Kraft.
  if (!known || known.group) return null;
  const measure = measureOf(exercise);
  let top: Top | null = null;
  for (const { weight, reps, seconds } of sets) {
    const value = measure === "best" ? (weight ? oneRep(weight, reps ?? 0) : null) : measure === "reps" ? reps : seconds;
    if (value && (!top || value > top.value)) top = { value, ...(weight !== undefined && { weight }), ...(reps !== undefined && { reps }), ...(seconds !== undefined && { seconds }) };
  }
  return top;
}

const jump = ({ top, before }: Best) => (before ? top.value / before : 0);

/** Je Übung der Tag, an dem der beste Wert zum ersten Mal erreicht war, der jüngste zuerst. Am selben Tag steht der größte Sprung vorn. */
export const recordsOf = (list: Progress[]): RecordOf[] => list.flatMap(({ exercise, points }): RecordOf[] => {
  let best: RecordOf | null = null;
  for (const { day, top } of points) if (top && (!best || top.value > best.top.value)) best = { exercise, day, top, before: best && best.top.value };
  return best ? [best] : [];
}).sort((a, b) => b.day.localeCompare(a.day) || jump(b) - jump(a) || a.exercise.localeCompare(b.exercise));

export type Bests = Partial<Record<string, number>>;
export const bestsOf = (records: Best[]): Bests => Object.fromEntries(records.map(({ exercise, top }) => [exercise, top.value]));

/** Nimmt Trainings dazu, die noch auf dem Gerät warten. */
export function withWaiting(known: Bests, waiting: { sets: DoneSet[] }[]): Bests {
  const bests = { ...known };
  for (const { sets } of waiting) for (const { exercise } of sets) bests[exercise] = Math.max(bests[exercise] ?? 0, topOf(exercise, sets.filter((set) => set.exercise === exercise))?.value ?? 0) || undefined;
  return bests;
}

/** Was an diesem Training besser war als alles davor, der größte Sprung zuerst. Eine Übung zum ersten Mal ist noch kein Rekord. */
export function newBests(sets: DoneSet[], known: Bests): Best[] {
  return [...new Set(sets.map(({ exercise }) => exercise))].flatMap((exercise): Best[] => {
    const [top, before] = [topOf(exercise, sets.filter((set) => set.exercise === exercise)), known[exercise]];
    return top && before !== undefined && top.value > before + 1e-9 ? [{ exercise, top, before }] : [];
  }).sort((a, b) => jump(b) - jump(a));
}

export const BAR = 20;
const plates = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
export type Plate = (typeof plates)[number];
/** Die Scheiben je Seite, von innen nach außen, mit einer Stange von 20 kg. Was kleiner als die kleinste Scheibe ist, fällt weg. */
export function platesOf(weight: number): Plate[] {
  let left = (weight - BAR) / 2;
  return plates.flatMap((plate) => {
    const count = Math.max(Math.floor(left / plate + 1e-9), 0);
    left -= count * plate;
    return Array<Plate>(count).fill(plate);
  });
}
