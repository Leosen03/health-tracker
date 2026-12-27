import { forecast } from "./ablauf";
import { type Body, burned } from "./kalorien";
import type { PlanDay } from "./plaene";
import { type PlanItem, secondsOf } from "./programme";
import type { Level, Runs } from "./tagesziele";
import { exerciseOf } from "./uebungen";
import { fitTo } from "./woche";
import { type Goal, finishers } from "./ziel";

export type Place = "gym" | "zuhause";
export type Wishes = { goal: Goal; place: Place; level: Level; /** Trainings pro Woche. */ count: number; minutes: number; runs: boolean };

/** Bewegungen mit passenden Übungen: Studio für Neue und Geübte, Zuhause für Neue und Geübte. `main` sind die schweren Übungen am Anfang. */
const slots = {
  squatA: { main: true, of: ["beinpresse", "kniebeuge", "luftkniebeuge", "sprungkniebeuge"] },
  squatB: { main: true, of: ["goblet-squat", "bulgarische-kniebeuge", "ausfallschritt-zurueck", "kosakenhocke"] },
  hingeA: { main: true, of: ["rumaenisches-kreuzheben", "rumaenisches-kreuzheben", "glute-bridge", "standwaage"] },
  hingeB: { main: true, of: ["hueftstossen", "kreuzheben", "standwaage", "glute-bridge-einbeinig"] },
  pushA: { main: true, of: ["brustpresse", "bankdruecken", "knie-liegestuetze", "liegestuetze"] },
  pushB: { main: true, of: ["schraegbankdruecken", "schraegbankdruecken", "breite-liegestuetze", "archer-liegestuetze"] },
  pullA: { main: true, of: ["rudern-kabel", "rudern-langhantel", "superman-zug", "superman-zug"] },
  pullB: { main: true, of: ["latzug", "klimmzuege", "ellenbogenrudern", "ellenbogenrudern"] },
  press: { main: true, of: ["schulterdruecken", "ueberkopfdruecken", "schultertippen", "pike-liegestuetze"] },
  side: { of: ["seitheben", "seitheben-kabel", "schneeengel", "hindu-liegestuetze"] },
  rear: { of: ["reverse-fly", "face-pull", "ytw", "ytw"] },
  fly: { of: ["butterfly", "fliegende-kabel", "liegestuetze", "breite-liegestuetze"] },
  biceps: { of: ["curls-kurzhantel", "curls-langhantel", "bein-curls", "bein-curls"] },
  triceps: { of: ["trizepsdruecken", "trizeps-ueber-kopf", "enge-liegestuetze", "diamant-liegestuetze"] },
  curl: { of: ["beinbeuger", "beinbeuger", "brueckengang", "brueckengang"] },
  extend: { of: ["beinstrecker", "beinstrecker", "tiefe-halten", "tiefe-halten"] },
  calves: { of: ["wadenheben-stehend", "wadenheben-stehend", "wadenheben-frei", "wadenheben-einbeinig"] },
  coreA: { of: ["unterarmstuetz", "beinheben-haengend", "kaefer", "beinheben-liegend"] },
  coreB: { of: ["kabelcrunch", "kabelcrunch", "seitstuetz", "fahrrad-crunch"] },
} satisfies Record<string, { main?: true; of: [string, string, string, string] }>;
type Slot = keyof typeof slots;

type Template = { name: string; half: "upper" | "lower" | "full"; slots: Slot[] };
const templates = {
  fullA: { name: "Ganzkörper A", half: "full", slots: ["squatA", "pushA", "pullA", "hingeA", "side", "coreA"] },
  fullB: { name: "Ganzkörper B", half: "full", slots: ["hingeB", "press", "pullB", "squatB", "triceps", "biceps", "coreB"] },
  fullC: { name: "Ganzkörper C", half: "full", slots: ["squatB", "pushB", "pullA", "curl", "rear", "calves", "coreA"] },
  upperA: { name: "Oberkörper A", half: "upper", slots: ["pushA", "pullB", "press", "pullA", "side", "triceps", "biceps"] },
  upperB: { name: "Oberkörper B", half: "upper", slots: ["pushB", "pullA", "pullB", "fly", "rear", "biceps", "triceps"] },
  lowerA: { name: "Unterkörper A", half: "lower", slots: ["squatA", "hingeA", "extend", "curl", "calves", "coreA"] },
  lowerB: { name: "Unterkörper B", half: "lower", slots: ["hingeB", "squatB", "curl", "extend", "calves", "coreB"] },
  push: { name: "Drücken", half: "upper", slots: ["pushA", "press", "pushB", "side", "triceps"] },
  pull: { name: "Ziehen", half: "upper", slots: ["pullB", "pullA", "rear", "biceps", "coreA"] },
  legs: { name: "Beine", half: "lower", slots: ["squatA", "hingeA", "extend", "curl", "calves", "coreB"] },
} satisfies Record<string, Template>;

/** So oft pro Woche, so aufgeteilt. Jeder große Muskel ist möglichst zweimal dran. Bei sechs Trainings laufen drei Tage doppelt. */
const splits: (keyof typeof templates)[][] = [
  ["fullA"], ["fullA", "fullB"], ["fullA", "fullB", "fullC"], ["upperA", "lowerA", "upperB", "lowerB"], ["push", "pull", "legs", "upperB", "lowerB"], ["push", "pull", "legs"],
];
export const MOST = splits.length;

const once = (exercise: string, seconds: number): PlanItem => ({ exercise, sets: 1, from: seconds, to: seconds, rest: 0 });
const warmups = {
  gym: { upper: [once("rudergeraet", 300), once("armkreisen", 45)], lower: [once("fahrrad", 300), once("hueftkreisen", 30)], full: [once("rudergeraet", 300), once("hueftkreisen", 30)] },
  zuhause: { upper: [once("hampelmann", 60), once("armkreisen", 45)], lower: [once("hampelmann", 60), once("hueftkreisen", 30)], full: [once("hampelmann", 60), once("armkreisen", 45)] },
};
/** Aufwärmen, wenn dieselbe Übung am Ende als Ausdauer kommt. Jede Übung steht nur einmal im Training. */
const instead: Record<string, PlanItem> = { fahrrad: once("rudergeraet", 300), hampelmann: once("raupe", 60) };
const stretches = { upper: [once("dehnen-brust", 45), once("dehnen-ruecken", 60)], lower: [once("dehnen-huefte", 45), once("dehnen-innen", 60)], full: [once("dehnen-huefte", 45), once("dehnen-ruecken", 60)] };

/** Sätze, Wiederholungen und Pause je Ziel. Schwere Übungen: weniger Wiederholungen, mehr Pause. */
function amount(exercise: string, main: boolean, { goal, level }: Wishes): PlanItem {
  const { timed, equipment } = exerciseOf(exercise)!;
  const sets = Math.max((main && level === "used" ? 4 : 3) - (goal === "keep" ? 1 : 0), 2);
  const rest = main ? (goal === "lose" ? 90 : level === "used" ? 150 : 120) : goal === "lose" ? 60 : 75;
  if (timed) return { exercise, sets, from: 30, to: level === "used" ? 60 : 45, rest: 60 };
  if (equipment === "body") return { exercise, sets, from: 8, to: 15, rest: main ? 90 : 60 };
  const [from, to] = !main ? [10, 15] : goal === "lose" ? [8, 10] : level === "used" ? [6, 8] : [8, 10];
  return { exercise, sets, from: from!, to: to!, rest };
}

/** Stellt einen Plan nach festen Regeln zusammen. Dieselben Wünsche ergeben immer denselben Plan. */
export function suggestPlan(wishes: Wishes): PlanDay[] {
  const { goal, place, level, count, minutes, runs } = wishes;
  const column = (place === "gym" ? 0 : 2) + (level === "used" ? 1 : 0);
  return splits[Math.min(Math.max(count, 1), MOST) - 1]!.map((key) => {
    const { name, half, slots: wanted }: Template = templates[key];
    const work = wanted.map((slot) => amount(slots[slot].of[column]!, "main" in slots[slot], wishes));
    // Wer ohnehin läuft, braucht nach den Gewichten keine Ausdauer mehr.
    const finish = goal === "lose" && !runs ? finishers[place]! : [];
    const warmup = warmups[place][half].map((item) => (finish.some(({ exercise }) => exercise === item.exercise) ? instead[item.exercise]! : item));
    const items = [...warmup, ...work, ...finish, ...stretches[half]];
    // Wer neu ist, braucht nicht so viele Sätze. Dann bleibt das Training lieber kürzer.
    // Länger wird ein Training nur beim Aufbau. Zum Halten und Abnehmen reicht der Umfang.
    return { name, items: goal === "build" || secondsOf(items) > minutes * 60 ? fitTo(items, minutes, level === "new" ? 4 : undefined) : items };
  });
}

/** Was Training und Läufe über den Ruheumsatz hinaus verbrauchen, in kcal je Tag im Wochenschnitt. */
export function extraPerDay(days: PlanDay[], count: number, runs: Runs | null, body: Body) {
  const each = days.reduce((sum, { items }) => sum + burned(forecast(items), body).extra, 0) / days.length;
  const run = runs ? burned(forecast([runItem(runs.minutes)]), body).extra * runs.count : 0;
  return (each * count + run) / 7;
}
export const runItem = (minutes: number): PlanItem => once("laufen", minutes * 60);
