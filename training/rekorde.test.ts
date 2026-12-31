import { expect, test } from "vitest";
import { progressOf } from "./fortschritt";
import { bestsOf, newBests, platesOf, recordsOf, topOf, withWaiting } from "./rekorde";
import { muscleWeeks } from "./wochen";

// Alle Trainings sind erfunden.
const session = (day: string, sets: object[]) => ({ startedAt: `${day}T17:00:00Z`, timeZone: "Europe/Berlin", sets: sets as never });
const lift = (exercise: string, reps: number, weight?: number, set = 1, more = {}) => ({ exercise, set, reps, ...(weight !== undefined && { weight }), ...more });

test("der beste Satz ist der mit dem höchsten geschätzten Maximum, nicht der schwerste", () => {
  expect(topOf("bankdruecken", [lift("bankdruecken", 1, 80), lift("bankdruecken", 8, 70)])).toMatchObject({ weight: 70, reps: 8 });
  expect(topOf("bankdruecken", [lift("bankdruecken", 8), lift("bankdruecken", 0, 80)])).toBeNull();
  expect(topOf("liegestuetze", [lift("liegestuetze", 12), lift("liegestuetze", 15)])).toEqual({ value: 15, reps: 15 });
  expect(topOf("armkreisen", [{ exercise: "armkreisen", set: 1, seconds: 45 }])).toBeNull();
  expect(topOf("gibt-es-nicht", [lift("bankdruecken", 8, 70)])).toBeNull();
});

test("je Übung zählt der erste Tag mit dem besten Wert, dazu der Wert davor", () => {
  const records = recordsOf(progressOf([
    session("2026-03-20", [lift("bankdruecken", 8, 65), lift("liegestuetze", 10)]),
    session("2026-03-10", [lift("bankdruecken", 8, 65)]),
    session("2026-03-01", [lift("bankdruecken", 8, 60)]),
  ]));
  expect(records.map(({ exercise, day }) => [exercise, day])).toEqual([["liegestuetze", "2026-03-20"], ["bankdruecken", "2026-03-10"]]);
  expect(records[0]!.before).toBeNull();
  expect(records[1]!.before).toBeCloseTo(76);
});

test("mehrere Bestleistungen am selben Tag: der größte Sprung zuerst, das erste Mal zuletzt", () => {
  const records = recordsOf(progressOf([
    session("2026-03-10", [lift("bankdruecken", 8, 61), lift("kniebeuge", 5, 120), lift("beinpresse", 10, 100)]),
    session("2026-03-01", [lift("bankdruecken", 8, 60), lift("kniebeuge", 5, 100)]),
  ]));
  expect(records.map(({ exercise }) => exercise)).toEqual(["kniebeuge", "bankdruecken", "beinpresse"]);
});

test("ein Training, das noch auf dem Gerät wartet, zählt schon als früherer Wert", () => {
  const known = withWaiting({ bankdruecken: 76 }, [{ sets: [lift("bankdruecken", 8, 70), lift("latzug", 10, 50), lift("kniebeuge", 8)] as never }]);
  expect(newBests([lift("bankdruecken", 8, 65), lift("latzug", 10, 55), lift("kniebeuge", 8, 60)], known).map(({ exercise }) => exercise)).toEqual(["latzug"]);
});

test("ein Rekord braucht einen früheren Wert und muss ihn übertreffen, der größte Sprung steht vorn", () => {
  const known = bestsOf(recordsOf(progressOf([session("2026-03-01", [lift("bankdruecken", 8, 60), lift("kniebeuge", 5, 100), lift("liegestuetze", 10)])])));
  const now = [lift("bankdruecken", 8, 60), lift("kniebeuge", 6, 100), lift("liegestuetze", 14), lift("latzug", 10, 50)];
  expect(newBests(now, known).map(({ exercise }) => exercise)).toEqual(["liegestuetze", "kniebeuge"]);
  expect(newBests(now, {})).toEqual([]);
});

test("die Scheiben ergeben mit der Stange genau das Gewicht", () => {
  expect(platesOf(100)).toEqual([25, 15]);
  expect(platesOf(62.5)).toEqual([20, 1.25]);
  expect(platesOf(140)).toEqual([25, 25, 10]);
  for (let weight = 20; weight <= 500; weight += 2.5) expect(20 + 2 * platesOf(weight).reduce<number>((sum, plate) => sum + plate, 0)).toBe(weight);
  for (const weight of [0, 15, 20, 21]) expect(platesOf(weight)).toEqual([]);
});

test("Sätze je Muskel und Woche: helfende halb, links und rechts zusammen, leere Wochen sind 0", () => {
  const sides = [1, 2].flatMap((set) => ["links", "rechts"].map((side) => lift("rudern-kurzhantel", 10, 20, set, { side })));
  const weeks = muscleWeeks(progressOf([session("2026-03-17", [...sides, { exercise: "armkreisen", set: 1, seconds: 45 }]), session("2026-03-02", [lift("bankdruecken", 8, 60, 1), lift("bankdruecken", 8, 60, 2), lift("bankdruecken", 8, 60, 3)])]), "2026-03-18", 21);
  expect(weeks.map(({ week, sets }) => [week, sets])).toEqual([["2026-02-23", 0], ["2026-03-02", 3], ["2026-03-09", 0], ["2026-03-16", 2]]);
  expect(weeks[1]!.muscles).toEqual({ chest: 3, triceps: 1.5, shoulders: 1.5 });
  expect(weeks[3]!.muscles).toMatchObject({ lats: 2, biceps: 1 });
});

test("zwei Trainings am selben Tag zählen ihre Sätze zusammen", () => {
  const [one] = progressOf([session("2026-03-02", [lift("bankdruecken", 8, 60)]), session("2026-03-02", [lift("bankdruecken", 8, 60)])]);
  expect(one!.points[0]!.sets).toBe(2);
});
