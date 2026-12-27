import { expect, test } from "vitest";
import { type Counted, favourites, monthOf, targetOf, weekOf } from "./tafel";
import { programs } from "./programme";

// Alle Trainings sind erfunden. Der 24.12.2026 ist ein Donnerstag.
const TODAY = "2026-12-24";
const workout = (startedAt: string, exercise = "bankdruecken", program = "gym"): Counted => ({ startedAt, timeZone: "Europe/Berlin", program, sets: [{ exercise, set: 1, ...(exercise === "laufen" ? { seconds: 1800 } : { reps: 8, weight: 60 }) }] });

test("30 Tage bis heute, zwei Trainings an einem Tag sind ein Feld", () => {
  const month = monthOf([workout("2026-12-24T09:00:00Z"), workout("2026-12-24T17:00:00Z"), workout("2026-11-25T17:00:00Z"), workout("2026-11-24T17:00:00Z")], TODAY);
  expect(month).toHaveLength(30);
  expect(month.filter(({ trained }) => trained).map(({ day }) => day)).toEqual(["2026-11-25", TODAY]);
});

test("es zählt der Tag am Ort des Trainings, die Woche beginnt am Montag", () => {
  // Sonntag 23:30 in UTC ist in Berlin schon Montag.
  const week = [workout("2026-12-20T23:30:00Z"), workout("2026-12-20T20:00:00Z"), workout("2026-12-22T17:00:00Z", "laufen", "lauf")];
  expect(weekOf(week, TODAY)).toEqual({ strength: 1, runs: 1 });
  expect(weekOf([workout("2026-12-23T17:00:00Z", "laufen", "eigen")], TODAY)).toEqual({ strength: 1, runs: 1 });
});

test("die häufigsten Übungen zuerst, höchstens sieben Trainings, alte und Läufe nicht", () => {
  const often = Array.from({ length: 9 }, (_, index) => workout(`2026-12-${String(index + 10)}T17:00:00Z`));
  const found = favourites([...often, workout("2026-12-11T17:00:00Z", "kniebeuge"), workout("2026-08-01T17:00:00Z", "latzug"), workout("2026-12-12T17:00:00Z", "laufen", "lauf")], TODAY);
  expect(found.map(({ exercise, points }) => [exercise, points.length])).toEqual([["bankdruecken", 7], ["kniebeuge", 1]]);
  expect(found[0]!.points.at(-1)!.day).toBe("2026-12-18");
});

test("die Empfehlung richtet sich nach dem gewählten Plan, dann nach anderen, sonst nach Startwerten", () => {
  const own = { exercise: "bankdruecken", sets: 5, from: 5, to: 5, rest: 180 };
  expect(targetOf("bankdruecken", [own], programs)).toEqual(own);
  expect(targetOf("bankdruecken", [], programs)).toMatchObject({ sets: 4, from: 6, to: 8 });
  expect(targetOf("brustpresse", [], programs)).toMatchObject({ sets: 3, from: 8, to: 12 });
});
