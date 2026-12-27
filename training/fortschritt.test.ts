import { expect, test } from "vitest";
import { cutOff, progressOf, seriesOf, trendOf, volumeOf } from "./fortschritt";

// Alle Trainings sind erfunden.
const session = (day: string, sets: object[], at = "17:00:00") => ({ startedAt: `${day}T${at}Z`, timeZone: "Europe/Berlin", sets: sets as never });
const bench = (reps: number, weight?: number) => ({ exercise: "bankdruecken", set: 1, reps, ...(weight !== undefined && { weight }) });

test("je Übung und Tag das beste Ergebnis, ältere zuerst, ohne Aufwärmen", () => {
  const [one, ...others] = progressOf([
    session("2026-03-10", [bench(8, 60), bench(6, 65), { exercise: "armkreisen", set: 1, seconds: 45 }]),
    session("2026-03-03", [bench(8, 60)]),
  ]);
  expect(others).toEqual([]);
  expect(one).toMatchObject({ exercise: "bankdruecken" });
  expect(one!.points.map(({ day, weight }) => [day, weight])).toEqual([["2026-03-03", 60], ["2026-03-10", 65]]);
  expect(one!.points[1]).toMatchObject({ volume: 870, reps: 8 });
  expect(one!.points[1]!.best).toBeCloseTo(78);
});

test("es zählt der Tag am Ort, zwei Trainings an einem Tag werden eins", () => {
  const [one] = progressOf([session("2026-03-10", [bench(5, 70)], "23:30:00"), session("2026-03-11", [bench(8, 60)])]);
  expect(one!.points).toHaveLength(1);
  expect(one!.points[0]).toMatchObject({ day: "2026-03-11", weight: 70, volume: 830 });
});

test("fehlt das Gewicht, fehlt der Punkt, und nichts wird zu 0", () => {
  const [one] = progressOf([session("2026-03-10", [bench(8)]), session("2026-03-12", [bench(8, 60)])]);
  expect(one!.points[0]).toMatchObject({ weight: null, best: null });
  expect(seriesOf(one!).map(({ value }) => value)).toEqual([76]);
});

test("ohne Gewicht zählen Wiederholungen, nach der Uhr Sekunden", () => {
  const list = progressOf([session("2026-03-10", [{ exercise: "liegestuetze", set: 1, reps: 12 }, { exercise: "unterarmstuetz", set: 1, seconds: 60 }])]);
  expect(Object.fromEntries(list.map((one) => [one.exercise, seriesOf(one)[0]!.value]))).toEqual({ liegestuetze: 12, unterarmstuetz: 60 });
});

test("die meistgenutzten Übungen stehen vorn", () => {
  const squat = { exercise: "kniebeuge", set: 1, reps: 8, weight: 80 };
  expect(progressOf([session("2026-03-10", [bench(8, 60), squat]), session("2026-03-12", [squat])]).map(({ exercise }) => exercise)).toEqual(["kniebeuge", "bankdruecken"]);
});

test("Trend: erst ab vier Trainings, sonst wäre es geraten", () => {
  expect(trendOf([60, 62, 65])).toBeNull();
  expect(trendOf([60, 62, 64, 70])).toMatchObject({ level: "up" });
  expect(trendOf([60, 60, 60.5, 60])).toMatchObject({ level: "flat" });
  expect(trendOf([70, 66, 62, 60])).toMatchObject({ level: "down" });
  // Ein einzelner Ausreißer am Ende macht noch keinen Trend.
  expect(trendOf([60, 60, 60, 60, 60, 63])).toMatchObject({ level: "flat" });
});

test("90 Tage zählen heute mit", () => {
  expect(cutOff("2026-03-31", 90)).toBe("2026-01-01");
});

test("bewegtes Gewicht je Woche, auch leere Wochen", () => {
  const list = progressOf([session("2026-03-02", [bench(10, 50)]), session("2026-03-17", [bench(10, 60)])]);
  expect(volumeOf(list, "2026-03-20", 19)).toEqual([{ week: "2026-03-02", value: 500 }, { week: "2026-03-09", value: 0 }, { week: "2026-03-16", value: 600 }]);
});

test("lauter Nullen sind kein Rückgang", () => {
  expect(trendOf([0, 0, 0, 0])).toMatchObject({ level: "flat" });
});
