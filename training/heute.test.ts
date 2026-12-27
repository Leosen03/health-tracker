import { expect, test } from "vitest";
import type { Workout } from "./eingabe";
import { doneLoad, trainingToday } from "./heute";
import { programs } from "./programme";
import type { Program } from "./programme";

const gym = programs.find(({ key }) => key === "gym")!;
// Der 15.1.2026 ist ein Donnerstag.
const THURSDAY = "2026-01-15";
const workout = (startedAt: string, change: Partial<Workout> = {}): Workout => ({
  id: startedAt, startedAt, timeZone: "Europe/Berlin", seconds: 3600, name: "Oberkörper A", program: "gym", goal: "build", kcal: 300, sets: [{ exercise: "bankdruecken", set: 1, reps: 8, weight: 60 }], ...change,
});

test("an einem Trainingstag steht das Training des Tages da", () => {
  const found = trainingToday([], [0, 3], gym, THURSDAY);
  expect(found.kind).toBe("planned");
  expect(found.week.map(({ planned }) => planned)).toEqual([true, false, false, true, false, false, false]);
  expect(found.week.map(({ state }) => state)).toEqual(["past", "past", "past", "now", "later", "later", "later"]);
  expect(found.next.when).toBe("am Montag");
});

test("an einem freien Tag steht das nächste da, auch über den Sonntag hinweg", () => {
  expect(trainingToday([], [0, 4], gym, THURSDAY)).toMatchObject({ kind: "rest", next: { when: "morgen" } });
  expect(trainingToday([], [1, 5], gym, THURSDAY)).toMatchObject({ kind: "rest", next: { when: "am Samstag" } });
  expect(trainingToday([], [0, 1], gym, "2026-01-18")).toMatchObject({ kind: "rest", next: { when: "morgen" } });
});

test("wer jede Woche nur einmal trainiert, bekommt für nächste Woche den nächsten Teil", () => {
  const own: Program = { ...gym, key: "eigen", own: true, days: gym.days.slice(0, 2) };
  const [first, second] = ["2026-01-15", "2026-01-22"].map((day) => trainingToday([], [3], own, day));
  expect(first).toMatchObject({ kind: "planned", next: { when: "am Donnerstag" } });
  expect(first!.next.day).toBe((second as { day: number }).day);
  expect(first!.next.day).not.toBe((first as { day: number }).day);
});

test("geschafft ist es am Tag vor Ort, ein Lauf allein reicht nicht", () => {
  // 23:30 Uhr in Berlin am 14., in UTC noch derselbe Tag; 0:30 Uhr am 15. ist in UTC der 14.
  expect(trainingToday([workout("2026-01-14T22:30:00.000Z")], [3], gym, THURSDAY).kind).toBe("planned");
  expect(trainingToday([workout("2026-01-14T23:30:00.000Z")], [3], gym, THURSDAY).kind).toBe("done");
  const run = trainingToday([workout("2026-01-15T10:00:00.000Z", { program: "lauf", sets: [{ exercise: "laufen", set: 1, seconds: 1200 }] })], [3], gym, THURSDAY);
  expect(run.kind).toBe("planned");
  expect(run.week[3]!.trained).toBe(true);
});

test("die Woche der Zeitumstellung hat sieben Tage", () => {
  const { week } = trainingToday([workout("2026-03-29T10:00:00.000Z")], [0, 6], gym, "2026-03-29");
  expect(week.map(({ trained }) => trained)).toEqual([false, false, false, false, false, false, true]);
});

test("Muskeln aus geschafften Sätzen, auch ohne Kraftübungen", () => {
  expect(doneLoad([workout("2026-01-15T10:00:00.000Z")])).toMatchObject({ chest: 1 });
  expect(doneLoad([workout("2026-01-15T10:00:00.000Z", { sets: [{ exercise: "laufen", set: 1, seconds: 600 }] })])).toEqual({});
  // Aus einer neueren Fassung der App, hier noch unbekannt.
  expect(doneLoad([workout("2026-01-15T10:00:00.000Z", { sets: [{ exercise: "gibt-es-noch-nicht", set: 1, reps: 8 }] })])).toEqual({});
});
