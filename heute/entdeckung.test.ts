import { expect, test } from "vitest";
import { type Facts, discoveriesOf, discoveryOf } from "./entdeckung";
import { type Days, addSpark } from "./funken";
import { shiftDay } from "./rechnen";

const TODAY = "2026-10-27"; // ein Dienstag
const none: Facts = { steps: [], sleep: [], pulse: [], water: [], caffeine: [], mood: [], trainings: [], habits: [], days: new Map() };
const days = (length: number, value: (ago: number) => number) => Array.from({ length }, (_, index) => ({ day: shiftDay(TODAY, -index - 1), value: value(index + 1) }));
const find = (facts: Partial<Facts>, part: string) => discoveriesOf({ ...none, ...facts }, TODAY).find((one) => one?.question.includes(part));

test("ohne Werte gibt es keine Entdeckung", () => {
  expect(discoveriesOf(none, TODAY).some((one) => one)).toBe(false);
  expect(discoveryOf(discoveriesOf(none, TODAY), TODAY)).toBeNull();
});

test("heute zählt nicht mit, sonst änderte sich die Antwort im Lauf des Tages", () => {
  const steps = days(14, (ago) => (ago <= 7 ? 9000 : 8000));
  const before = discoveriesOf({ ...none, steps }, TODAY);
  expect(before.find((one) => one?.question.includes("letzten sieben"))).toEqual({ question: "Wie viele Schritte waren es in den letzten sieben Tagen?", answer: "63.000", detail: "7.000 mehr als in den sieben Tagen davor." });
  expect(discoveriesOf({ ...none, steps: [...steps, { day: TODAY, value: 50_000 }] }, TODAY)).toEqual(before);
});

test("fehlt ein Tag, gibt es keine Wochensumme", () => {
  expect(find({ steps: days(14, () => 9000).filter((_, index) => index !== 3) }, "letzten sieben Tagen")).toBeUndefined();
  expect(find({ steps: days(7, () => 9000) }, "letzten sieben Tagen")!.detail).toBe("Im Schnitt 9.000 am Tag.");
});

test("ein Wochentag gewinnt nur mit genug Werten und ohne Gleichstand", () => {
  // Vor drei Tagen war Samstag.
  const saturdays = (ago: number) => (ago % 7 === 3 ? 12_000 : 7000);
  expect(find({ steps: days(21, saturdays) }, "gehst du am meisten")).toMatchObject({ answer: "Samstag", detail: "Im Schnitt 12.000 Schritte, gerechnet aus 21 Tagen." });
  expect(find({ steps: days(20, saturdays) }, "gehst du am meisten")).toBeUndefined();
  expect(find({ steps: days(28, (ago) => (ago % 7 === 3 ? 7050 : 7000)) }, "gehst du am meisten")).toBeUndefined();
});

test("Wasser, Training, Schlaf und Ruhepuls", () => {
  expect(find({ water: days(3, () => 1500) }, "Wasser")).toMatchObject({ answer: "4,5 Liter", detail: "An 3 Tagen, im Schnitt 1,5 Liter." });
  expect(find({ trainings: [{ day: shiftDay(TODAY, -2), seconds: 5400 }] }, "trainiert")!.detail).toBe("In 1 Training.");
  expect(find({ trainings: [{ day: shiftDay(TODAY, -40), seconds: 5400 }] }, "trainiert")).toBeUndefined();
  expect(find({ sleep: days(10, (ago) => (ago === 3 ? 560 : 430)) }, "längste Nacht")).toMatchObject({ answer: "9 Std. 20 Min.", detail: "In der Nacht auf Samstag, 24. Oktober, verglichen mit 9 anderen Nächten." });
  expect(find({ pulse: days(10, (ago) => (ago === 1 || ago === 5 ? 49 : 55)) }, "Ruhepuls")).toMatchObject({ answer: "49", detail: "Schläge pro Minute am Montag, 26. Oktober, verglichen mit 9 anderen Tagen." });
});

test("nach drei Tagen mit Einträgen gibt es immer eine Entdeckung, ganz gleich in welchem Bereich", () => {
  const tracked: Days = new Map();
  [1, 2].forEach((ago) => addSpark(tracked, shiftDay(TODAY, -ago), "weight"));
  addSpark(tracked, TODAY, "weight");
  expect(discoveryOf(discoveriesOf({ ...none, days: tracked }, TODAY), TODAY)).toBeNull();
  addSpark(tracked, shiftDay(TODAY, -3), "weight");
  expect(discoveryOf(discoveriesOf({ ...none, days: tracked }, TODAY), TODAY)).toMatchObject({ answer: "3 Tage", detail: "Am häufigsten beim Bereich Gewicht, an 3 Tagen." });
});

test("die häufigste Gewohnheit, aber nicht bei Gleichstand", () => {
  const habit = (name: string, length: number) => ({ name, days: days(length, () => 1).map(({ day }) => day) });
  expect(find({ habits: [habit("Lesen", 3), habit("Dehnen", 5)] }, "Gewohnheit")).toMatchObject({ answer: "Dehnen", detail: "An 5 Tagen. Auf Platz zwei: Lesen mit 3." });
  expect(find({ habits: [habit("Lesen", 5), habit("Dehnen", 5)] }, "Gewohnheit")).toBeUndefined();
});

test("am selben Tag bleibt die Frage, auch wenn eine andere dazukommt", () => {
  const some = { ...none, sleep: days(28, (ago) => 400 + ago), steps: days(28, (ago) => 7000 + ago).slice(1) };
  const more = { ...some, steps: days(28, (ago) => 7000 + ago) };
  const [early, late] = [discoveriesOf(some, TODAY), discoveriesOf(more, TODAY)];
  expect(late.filter((one) => one).length).toBeGreaterThan(early.filter((one) => one).length);
  const changed = late.filter((_, index) => discoveryOf(early, shiftDay(TODAY, index))?.question !== discoveryOf(late, shiftDay(TODAY, index))?.question);
  // Wechseln kann sie nur an den Tagen, an denen genau die neue Frage dran ist.
  expect(changed.length).toBeLessThan(4);
  expect(new Set(late.map((_, index) => discoveryOf(late, shiftDay(TODAY, index)))).size).toBe(late.filter((one) => one).length);
});
