import { expect, test } from "vitest";
import { restingRate } from "./kalorien";
import { averageSteps, dailyTargets, parseTrainingGoals, runsFor, stepGoal } from "./tagesziele";

// Erfundene Personen.
const body = { weight: 80, height: 180, age: 30 };
const input = { body, activity: "sitting", training: 0 } as const;

test("Erhalt ist Ruheumsatz mal Alltag plus Training", () => {
  const { kcal, spent } = dailyTargets({ ...input, goal: "keep" })!;
  expect(spent).toBeCloseTo(restingRate(body) * 1440 * 1.4);
  expect(kcal).toBe(2500);
  expect(dailyTargets({ ...input, goal: "keep", training: 200 })!.spent - spent).toBeCloseTo(200);
});

test("Abnehmen: ein Fünftel weniger, höchstens 500, und nie unter den Ruheumsatz oder 1500", () => {
  expect(dailyTargets({ ...input, goal: "lose" })!.kcal).toBe(2000);
  expect(dailyTargets({ ...input, goal: "lose", activity: "standing", training: 400 })!.change).toBeGreaterThanOrEqual(-500);
  for (const weight of [55, 65, 80, 110, 160]) for (const age of [20, 60, 90]) {
    const person = { weight, height: 160, age };
    const { kcal } = dailyTargets({ ...input, body: person, goal: "lose" })!;
    expect(kcal).toBeGreaterThanOrEqual(1500);
    expect(kcal).toBeGreaterThanOrEqual(restingRate(person) * 1440 - 25);
  }
});

test("Aufbau: ein kleiner Überschuss, höchstens 300", () => {
  expect(dailyTargets({ ...input, goal: "build" })!.change).toBeGreaterThan(200);
  expect(dailyTargets({ ...input, goal: "build", activity: "standing", training: 500 })!.change).toBeLessThanOrEqual(300);
});

test("kein Defizit unter 18, bei niedrigem Gewicht und ohne Größe und Alter gar kein Ziel", () => {
  expect(dailyTargets({ ...input, goal: "lose", body: { ...body, age: 17 } })).toMatchObject({ held: "young" });
  expect(dailyTargets({ ...input, goal: "lose", body: { ...body, weight: 62 } })).toMatchObject({ held: "light" });
  for (const missing of [{ height: null }, { age: null }]) expect(dailyTargets({ ...input, goal: "lose", body: { ...body, ...missing } })).toBeNull();
  for (const person of [{ ...body, age: 17 }, { ...body, weight: 62 }]) expect(dailyTargets({ ...input, goal: "lose", body: person })!.change).toBeGreaterThanOrEqual(-25);
});

test("lässt die Untergrenze kaum ein Defizit zu, sagt die App das", () => {
  expect(dailyTargets({ ...input, goal: "lose", body: { weight: 50, height: 150, age: 85 } })).toMatchObject({ kcal: 1500, held: "least" });
  expect(dailyTargets({ ...input, goal: "lose" })!.held).toBeUndefined();
});

test("Makros ergeben zusammen die Kalorien, auch bei sehr hohem Gewicht", () => {
  for (const goal of ["build", "lose", "keep"] as const) for (const weight of [50, 80, 120, 200, 350]) {
    const { kcal, protein, fat, carbohydrates } = dailyTargets({ ...input, goal, body: { weight, height: 175, age: 40 } })!;
    expect(Math.abs(protein * 4 + fat * 9 + carbohydrates * 4 - kcal)).toBeLessThan(40);
    expect(carbohydrates).toBeGreaterThan(50);
    expect(kcal % 50).toBe(0);
  }
  expect(dailyTargets({ ...input, goal: "lose" })!.protein).toBe(160);
});

test("Schritte bauen auf dem eigenen Schnitt auf", () => {
  expect(stepGoal("build", null)).toBe(7500);
  expect(stepGoal("lose", null)).toBe(10000);
  expect(stepGoal("lose", 5400)).toBe(7000);
  expect(stepGoal("lose", 9500)).toBe(10000);
  // Wer schon mehr geht, soll nicht weniger gehen.
  expect(stepGoal("build", 12300)).toBe(12000);
  expect(stepGoal("lose", 1200)).toBe(4000);
});

test("Läufe nur auf Wunsch, an freien Tagen mit Abstand", () => {
  expect(runsFor("lose", "new", false, [0, 2, 4])).toBeNull();
  expect(runsFor("lose", "used", true, [0, 2, 4])).toEqual({ count: 2, minutes: 30, days: [1, 5] });
  expect(runsFor("build", "new", true, [0, 1, 3, 4])).toEqual({ count: 1, minutes: 20, days: [2] });
  // Sind alle Tage belegt, bleibt offen, wann.
  expect(runsFor("lose", "used", true, [0, 1, 2, 3, 4, 5, 6])).toMatchObject({ count: 2, days: [] });
});

test("der Schnitt der Schritte zählt 14 volle Tage, heute nicht, und braucht fünf davon", () => {
  const day = (date: number, value: number) => ({ day: `2026-12-${String(date).padStart(2, "0")}`, value });
  const known = [day(24, 100), day(23, 6000), day(22, 7000), day(21, 8000), day(20, 9000), day(10, 10000), day(9, 50000)];
  expect(averageSteps(known, "2026-12-24")).toBe(8000);
  expect(averageSteps(known.slice(0, 5), "2026-12-24")).toBeNull();
});

test("Trainingsziele: Grenzen wie in der Tabelle, Läufe nur mit Dauer", () => {
  const good = { goal: "keep", steps: 8000, runs: 2, runMinutes: 30 };
  expect(parseTrainingGoals({ ...good, fremd: 1 })).toEqual(good);
  expect(parseTrainingGoals({ goal: "lose", steps: null, runs: null, runMinutes: null })).not.toBeNull();
  for (const wrong of [{ goal: "x" }, { steps: 999 }, { steps: 50_001 }, { steps: 8000.5 }, { steps: "8000" }, { runs: 0 }, { runs: 8 }, { runs: null }, { runMinutes: 4 }, { runMinutes: null }])
    expect(parseTrainingGoals({ ...good, ...wrong }), JSON.stringify(wrong)).toBeNull();
  expect(parseTrainingGoals(null)).toBeNull();
});
