import { describe, expect, test } from "vitest";
import type { Workout } from "./eingabe";
import { rangeOf, setCount, totalsOf, withWaiting } from "./summen";
import type { Waiting } from "./warteschlange";

// Alles erfunden und mit der Hand nachgerechnet.
const work = (id: string, startedAt: string, more: Partial<Workout> = {}): Workout => ({
  id, startedAt, timeZone: "Europe/Berlin", seconds: 3600, name: "Oberkörper A", program: "gym", goal: "build", kcal: 300,
  sets: [{ exercise: "bankdruecken", set: 1, reps: 8, weight: 60 }, { exercise: "bankdruecken", set: 2, reps: 7, weight: 60 }], ...more,
});
const week = { view: "woche", day: "2026-12-30" } as const; // Mo., 28.12.2026 bis So., 3.1.2027

describe("Sätze", () => {
  test("Aufwärmen, Dehnen und Ausdauer zählen nicht, eine Haltezeit schon, beide Seiten sind ein Satz", () => {
    expect(setCount([
      { exercise: "armkreisen", set: 1, seconds: 45 }, { exercise: "dehnen-brust", set: 1, seconds: 45 }, { exercise: "laufen", set: 1, seconds: 900 },
      { exercise: "bankdruecken", set: 1, reps: 8 }, { exercise: "bankdruecken", set: 2, reps: 0 },
      { exercise: "seitstuetz", set: 1, seconds: 40, side: "links" }, { exercise: "seitstuetz", set: 1, seconds: 40, side: "rechts" }, { exercise: "seitstuetz", set: 2, seconds: 30, side: "links" },
    ])).toBe(4);
  });
});

describe("Summen eines Zeitraums", () => {
  const all = [
    work("vor", "2026-12-27T22:59:00Z"), // So., 23:59 Uhr in Berlin
    work("a", "2026-12-27T23:00:00Z", { seconds: 1000 }), // Mo., 0:00 Uhr
    work("b", "2026-12-31T17:00:00Z", { seconds: 2000, sets: [{ exercise: "armkreisen", set: 1, seconds: 45 }, { exercise: "kniebeuge", set: 1, reps: 5 }] }),
    work("c", "2027-01-03T22:59:00Z", { seconds: 4000 }), // So., 23:59 Uhr
    work("nach", "2027-01-03T23:00:00Z"),
    work("lauf", "2026-12-29T17:00:00Z", { program: "lauf", seconds: 1800, sets: [{ exercise: "laufen", set: 1, seconds: 1800 }] }),
  ];

  test("eine Woche über den Jahreswechsel, ohne eigene Läufe", () => {
    expect(totalsOf(all, week, "workouts")).toEqual({ count: 3, seconds: 7000, sets: 5, reps: 35 });
  });
  test("Läufe zählen nur für sich", () => {
    expect(totalsOf(all, week, "runs")).toEqual({ count: 1, seconds: 1800, sets: 0, reps: 0 });
  });
  test("Monat und Jahr enden am Ort des Trainings", () => {
    expect(totalsOf(all, { view: "monat", day: "2026-12-30" }, "workouts").count).toBe(3);
    expect(totalsOf(all, { view: "jahr", day: "2027-01-01" }, "workouts").count).toBe(2);
    // In Auckland ist schon 2027, in Honolulu noch 2026.
    const [east, west] = [work("o", "2026-12-31T12:00:00Z", { timeZone: "Pacific/Auckland" }), work("w", "2027-01-01T09:00:00Z", { timeZone: "Pacific/Honolulu" })];
    expect(totalsOf([east, west], { view: "jahr", day: "2027-01-01" }, "workouts").count).toBe(1);
    expect(totalsOf([east, west], { view: "jahr", day: "2026-01-01" }, "workouts").count).toBe(1);
  });
  test("die Abfrage reicht für jede Zeitzone der Welt", () => {
    const { from, to } = rangeOf(week);
    expect(from <= "2026-12-27T10:00:00.000Z" && to >= "2027-01-04T12:00:00.000Z").toBe(true);
  });
  test("ein leerer Zeitraum ist wirklich 0", () => {
    expect(totalsOf([], week, "workouts")).toEqual({ count: 0, seconds: 0, sets: 0, reps: 0 });
  });
});

describe("was noch auf dem Gerät wartet", () => {
  const stored = { totals: totalsOf([work("a", "2026-12-29T10:00:00Z")], week, "workouts"), saved: ["a"] };
  const waits = (workout: Workout, refused?: string): Waiting => ({ workout, ...(refused && { refused }) });

  test("zählt mit", () => {
    expect(withWaiting(stored, [waits(work("neu", "2026-12-30T10:00:00Z"))], week, "workouts")).toEqual({ count: 2, seconds: 7200, sets: 4, reps: 30 });
  });
  test("zählt nicht doppelt, wenn es schon gespeichert ist und nur die Antwort fehlt", () => {
    expect(withWaiting(stored, [waits(work("a", "2026-12-29T10:00:00Z"))], week, "workouts")).toEqual(stored.totals);
  });
  test("zählt nicht, wenn es abgelehnt wurde, in einen anderen Zeitraum oder zu den Läufen gehört", () => {
    const list = [waits(work("x", "2026-12-30T10:00:00Z"), "Abgelehnt."), waits(work("y", "2026-12-20T10:00:00Z")), waits(work("z", "2026-12-30T10:00:00Z", { program: "lauf" }))];
    expect(withWaiting(stored, list, week, "workouts")).toEqual(stored.totals);
  });
});
