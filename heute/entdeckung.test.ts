import { expect, test } from "vitest";
import { type Facts, discoveriesOf, discoveryOf } from "./entdeckung";
import { shiftDay } from "./rechnen";

const TODAY = "2026-10-27"; // ein Dienstag
const none: Facts = { steps: [], sleep: [], pulse: [], water: [], caffeine: [], mood: [], trainings: [] };
const days = (length: number, value: (ago: number) => number) => Array.from({ length }, (_, index) => ({ day: shiftDay(TODAY, -index - 1), value: value(index + 1) }));
const find = (facts: Partial<Facts>, part: string) => discoveriesOf({ ...none, ...facts }, TODAY).find(({ question }) => question.includes(part));

test("ohne Werte gibt es keine Entdeckung", () => {
  expect(discoveriesOf(none, TODAY)).toEqual([]);
  expect(discoveryOf([], TODAY)).toBeNull();
});

test("heute zählt nicht mit, sonst änderte sich die Antwort im Lauf des Tages", () => {
  const steps = days(14, (ago) => (ago <= 7 ? 9000 : 8000));
  const before = discoveriesOf({ ...none, steps }, TODAY);
  expect(before[0]).toEqual({ question: "Wie viele Schritte waren es in den letzten sieben Tagen?", answer: "63.000", detail: "7.000 mehr als in den sieben Tagen davor." });
  expect(discoveriesOf({ ...none, steps: [...steps, { day: TODAY, value: 50_000 }] }, TODAY)).toEqual(before);
});

test("fehlt ein Tag, gibt es keine Wochensumme", () => {
  expect(find({ steps: days(14, () => 9000).filter((_, index) => index !== 3) }, "letzten sieben Tagen")).toBeUndefined();
  expect(find({ steps: days(7, () => 9000) }, "letzten sieben Tagen")!.detail).toBe("Im Schnitt 9.000 am Tag.");
});

test("ein Wochentag gewinnt nur mit genug Werten und ohne Gleichstand", () => {
  // Vor drei Tagen war Samstag.
  const saturdays = (ago: number) => (ago % 7 === 3 ? 12_000 : 7000);
  expect(find({ steps: days(21, saturdays) }, "gehst du am meisten")).toMatchObject({ answer: "Samstag", detail: "Im Schnitt 12.000 Schritte." });
  expect(find({ steps: days(20, saturdays) }, "gehst du am meisten")).toBeUndefined();
  expect(find({ steps: days(28, () => 7000) }, "gehst du am meisten")).toBeUndefined();
});

test("Wasser, Training, Schlaf und Ruhepuls", () => {
  expect(find({ water: days(3, () => 1500) }, "Wasser")).toMatchObject({ answer: "4,5 Liter", detail: "An 3 Tagen, im Schnitt 1,5 Liter." });
  expect(find({ trainings: [{ day: shiftDay(TODAY, -2), seconds: 5400 }] }, "trainiert")!.detail).toBe("In 1 Training.");
  expect(find({ trainings: [{ day: shiftDay(TODAY, -40), seconds: 5400 }] }, "trainiert")).toBeUndefined();
  expect(find({ sleep: days(10, (ago) => (ago === 3 ? 560 : 430)) }, "lange geschlafen")!.detail).toContain("Nacht auf Samstag, 24. Oktober");
  expect(find({ pulse: days(10, (ago) => (ago === 1 || ago === 5 ? 49 : 55)) }, "Ruhepuls")).toMatchObject({ answer: "49 Schläge", detail: "Am Montag, 26. Oktober." });
});

test("jeden Tag kommt die nächste Frage, am selben Tag immer dieselbe", () => {
  const list = discoveriesOf({ ...none, steps: days(28, (ago) => 7000 + ago), sleep: days(28, (ago) => 400 + ago) }, TODAY);
  expect(list.length).toBeGreaterThan(3);
  expect(discoveryOf(list, TODAY)).toBe(discoveryOf(list, TODAY));
  expect(new Set(list.map((_, index) => discoveryOf(list, shiftDay(TODAY, index)))).size).toBe(list.length);
});
