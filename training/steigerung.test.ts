import { expect, test } from "vitest";
import type { DoneSet, Workout } from "./eingabe";
import type { PlanItem } from "./programme";
import { adviceFor, adviceLines, oneRep } from "./steigerung";

// Alle Trainings sind erfunden.
const NOW = new Date("2026-03-20T12:00:00Z");
const item = (change: Partial<PlanItem> = {}): PlanItem => ({ exercise: "bankdruecken", sets: 3, from: 6, to: 8, rest: 150, ...change });
/** Das neueste Training zuerst, jedes drei Tage früher als das davor. */
const history = (...sessions: [reps: number, weight?: number][][]) => trained("bankdruecken", ...sessions);
const trained = (exercise: string, ...sessions: [reps: number, weight?: number][][]): Workout[] => sessions.map((sets, index) => ({
  id: String(index), startedAt: new Date(NOW.getTime() - (index * 3 + 1) * 86_400_000).toISOString(), timeZone: "Europe/Berlin", seconds: 3600, name: "x", program: "gym", goal: "build", kcal: null,
  sets: sets.map(([reps, weight], set): DoneSet => ({ exercise, set: set + 1, reps, ...(weight !== undefined && { weight }) })),
}));
const three = (reps: number, weight?: number): [number, number?][] => [[reps, weight], [reps, weight], [reps, weight]];

test("geschätztes Maximum nach Epley, eine Wiederholung ist schon das Maximum", () => {
  expect(oneRep(60, 8)).toBeCloseTo(76);
  expect(oneRep(100, 1)).toBe(100);
  expect(oneRep(100, 0)).toBeNull();
});

test("ohne früheres Training oder ohne Gewicht wird nichts erfunden", () => {
  expect(adviceFor([], item(), NOW)).toMatchObject({ kind: "start" });
  expect(adviceFor(history(three(8)), item(), NOW)).toMatchObject({ kind: "start" });
  expect(adviceFor([], item(), NOW)).not.toHaveProperty("weight");
});

test("jeder Satz bei der oberen Zahl: mehr Gewicht", () => {
  expect(adviceFor(history(three(8, 60)), item(), NOW)).toMatchObject({ kind: "raise", weight: 62.5, change: 2.5, reps: 6 });
  // Ein krummes Gewicht bleibt im eigenen Raster.
  expect(adviceFor(history(three(8, 61.25)), item(), NOW)).toMatchObject({ kind: "raise", weight: 63.75 });
});

test("60 kg mit 12 Wiederholungen: Rechnerisch gehen danach 65 kg mit 8", () => {
  const advice = adviceFor(history(three(12, 60)), item({ from: 8, to: 12 }), NOW);
  expect(advice).toMatchObject({ kind: "raise", weight: 65, change: 5, reps: 8 });
  expect(advice!.why).toContain("8 mit 65 kg");
  expect(adviceFor(history(three(12, 60)), item(), NOW)).toMatchObject({ kind: "raise", weight: 65, reps: 8 });
});

test("die Wiederholungen mit dem neuen Gewicht passen zum geschätzten Maximum, in jedem Bereich", () => {
  for (const exercise of ["bankdruecken", "schraegbankdruecken", "beinpresse", "seitheben"]) for (const [from, to] of [[5, 6], [6, 8], [8, 12], [12, 15]] as const)
    for (let weight = 5; weight <= 200; weight += 5) for (let reps = to; reps <= to + 6; reps++) {
      const advice = adviceFor(trained(exercise, three(reps, weight)), item({ exercise, from, to }), NOW)!;
      if (advice.kind !== "raise") continue;
      // Nur bei ganz leichten Gewichten ist der kleinste Schritt zu groß zum Rechnen, und dann steht das auch da.
      if (advice.why.includes("Schritt ist groß")) { expect(weight).toBeLessThanOrEqual(10); expect(advice.reps).toBeLessThan(from); continue; }
      // Nie mehr, als die Formel hergibt, und nie über den Bereich hinaus.
      expect(oneRep(advice.weight!, advice.reps!)!).toBeLessThanOrEqual(oneRep(weight, reps)! + 1e-6);
      expect(advice.reps).toBeLessThanOrEqual(to);
      // Höchstens zehn Prozent mehr. Nur der kleinste Schritt der Hantel darf größer sein.
      expect(advice.change!).toBeLessThanOrEqual(Math.max(weight * 0.1, exercise === "beinpresse" || exercise === "bankdruecken" ? 2.5 : weight < 10 ? 1 : 2));
    }
});

test("weit über der oberen Zahl: ein größerer Schritt, aber nie über zehn Prozent", () => {
  expect(adviceFor(history(three(12, 60)), item(), NOW)).toMatchObject({ kind: "raise", weight: 65 });
  expect(adviceFor(history(three(20, 100)), item(), NOW)).toMatchObject({ kind: "raise", weight: 110 });
});

test("es zählt der schwächste Satz", () => {
  expect(adviceFor(history([[12, 60], [12, 60], [8, 60]]), item(), NOW)).toMatchObject({ kind: "raise", weight: 62.5 });
  expect(adviceFor(history([[8, 60], [8, 60], [7, 60]]), item(), NOW)).toMatchObject({ kind: "reps", weight: 60, reps: 8 });
  // Zwei von drei Sätzen reichen nicht.
  expect(adviceFor(history([[8, 60], [8, 60]]), item(), NOW)).toMatchObject({ kind: "hold", weight: 60 });
});

test("ist der kleinste Schritt noch zu groß, kommen erst Wiederholungen dazu, höchstens fünf über dem Ziel", () => {
  const raises = item({ exercise: "seitheben", from: 12, to: 15 });
  const advice = adviceFor(trained("seitheben", three(15, 5)), raises, NOW);
  expect(advice).toMatchObject({ kind: "reps", weight: 5, reps: 20 });
  expect(adviceFor(trained("seitheben", three(20, 5)), raises, NOW)).toMatchObject({ kind: "raise", weight: 6 });
});

test("einmal zu schwer heißt wiederholen, zweimal heißt leichter", () => {
  expect(adviceFor(history(three(4, 60), three(8, 57.5)), item(), NOW)).toMatchObject({ kind: "hold", weight: 60 });
  expect(adviceFor(history(three(4, 60), three(5, 60)), item(), NOW)).toMatchObject({ kind: "lower", weight: 55, change: -5 });
});

test("drei Trainings ohne Fortschritt: leichter, und danach geht es wieder aufwärts", () => {
  const stuck = history(three(7, 60), three(7, 60), three(7, 60));
  expect(adviceFor(stuck, item(), NOW)).toMatchObject({ kind: "lower", weight: 55 });
  expect(adviceFor(history(three(7, 60), three(7, 60), three(6, 60)), item(), NOW)).toMatchObject({ kind: "reps" });
  expect(adviceFor(history(three(8, 55), three(7, 60), three(7, 60), three(7, 60)), item(), NOW)).toMatchObject({ kind: "raise", weight: 57.5 });
});

test("nach drei Wochen Pause leichter einsteigen", () => {
  const later = new Date(NOW.getTime() + 22 * 86_400_000);
  expect(adviceFor(history(three(8, 60)), item(), later)).toMatchObject({ kind: "restart", weight: 55 });
});

test("beim Abstieg bleibt immer etwas Gewicht übrig", () => {
  expect(adviceFor(history(three(2, 2.5), three(2, 2.5)), item(), NOW)).toMatchObject({ kind: "hold", weight: 2.5 });
});

test("ohne Gewicht: schwerere Variante, sonst mehr Wiederholungen. Nach der Uhr gibt es keinen Rat", () => {
  const push = item({ exercise: "liegestuetze", from: 8, to: 15 });
  expect(adviceFor(trained("liegestuetze", three(15)), push, NOW)).toMatchObject({ kind: "variant" });
  expect(adviceFor(trained("liegestuetze", three(10)), push, NOW)).toMatchObject({ kind: "reps", reps: 11 });
  expect(adviceFor(trained("klimmzuege", three(10)), item({ exercise: "klimmzuege", from: 6, to: 10 }), NOW)).toMatchObject({ kind: "reps", reps: 11 });
  expect(adviceFor([], item({ exercise: "unterarmstuetz" }), NOW)).toBeNull();
});

test("ausgelassene Sätze oder ein kürzerer Plan sind kein Stillstand", () => {
  const reps = item({ from: 8, to: 12 });
  expect(adviceFor(history([[12, 60], [12, 60]], three(11, 60), three(10, 60)), reps, NOW)).toMatchObject({ kind: "hold", weight: 60 });
  // Früher vier Sätze, jetzt drei mit mehr Wiederholungen.
  expect(adviceFor(history(three(11, 60), [...three(10, 60), [10, 60]], [...three(9, 60), [9, 60]]), reps, NOW)).toMatchObject({ kind: "reps", weight: 60, reps: 12 });
  // Ein Satz mehr macht drei gleiche Trainings nicht zu Fortschritt.
  expect(adviceFor(history([...three(10, 60), [10, 60]], three(10, 60), three(10, 60)), reps, NOW)).toMatchObject({ kind: "lower" });
});

test("nie mehr als sich eintragen lässt", () => {
  const press = item({ exercise: "beinpresse", from: 8, to: 12 });
  expect(adviceFor(trained("beinpresse", three(12, 480)), press, NOW)!.weight).toBeLessThanOrEqual(500);
  expect(adviceFor(trained("beinpresse", three(12, 500)), press, NOW)).toMatchObject({ kind: "reps", weight: 500, reps: 13 });
});

test("schwerer und leichter Tag im Wechsel: Es zählt das letzte Training im selben Bereich", () => {
  const [heavy, light] = [item({ from: 6, to: 8 }), item({ from: 12, to: 15 })];
  expect(adviceFor(history(three(15, 70), three(7, 100)), heavy, NOW)).toMatchObject({ kind: "reps", weight: 100, reps: 8, similar: true });
  expect(adviceFor(history(three(8, 100), three(15, 70)), light, NOW)).toMatchObject({ kind: "raise", weight: 75, reps: 12, similar: true });
  // Ein zu schwerer Versuch ist kein anderer Tag.
  expect(adviceFor(history(three(2, 62.5), three(8, 60)), heavy, NOW)).toMatchObject({ kind: "lower", weight: 55 });
});

test("ohne Vergleich im selben Bereich rechnet die App das Gewicht herunter", () => {
  expect(adviceFor(history(three(8, 100)), item({ from: 12, to: 15 }), NOW)).toMatchObject({ kind: "lower", weight: 90, reps: 12 });
});

test("der Vorschlag nennt Gewicht, Sätze und Wiederholungen", () => {
  const lines = (workouts: Workout[], plan = item()) => adviceLines(adviceFor(workouts, plan, NOW)!, plan);
  expect(lines(history(three(8, 60)))).toEqual(["62,5 kg, 2,5 kg mehr", "3 × 6 Wdh."]);
  expect(lines(history(three(12, 60)), item({ from: 8, to: 12 }))).toEqual(["65 kg, 5 kg mehr", "3 × 8 Wdh."]);
  // Auch leichter ist gerechnet, nach der Pause aber bewusst vorsichtig.
  expect(lines(history(three(4, 60), three(5, 60)))).toEqual(["55 kg, 5 kg weniger", "3 × 7 Wdh."]);
  expect(adviceLines(adviceFor(history(three(8, 60)), item(), new Date(NOW.getTime() + 22 * 86_400_000))!, item())).toEqual(["55 kg, 5 kg weniger", "3 × 6 Wdh."]);
  expect(lines(history(three(7, 60)))).toEqual(["60 kg", "3 × 8 Wdh."]);
  expect(lines(history(three(4, 60), three(8, 57.5)))).toEqual(["60 kg", "3 × 6 Wdh."]);
  // Die Zahl der Sätze kommt aus dem Plan, nicht vom letzten Mal.
  expect(lines(history([[8, 60], [8, 60]]))).toEqual(["60 kg", "3 × 8 Wdh."]);
  expect(lines(history(three(8, 60)), item({ sets: 1 }))).toEqual(["62,5 kg, 2,5 kg mehr", "6 Wdh."]);
});

test("ohne Gewicht stehen nur Sätze und Wiederholungen da, einseitige Übungen zählen je Seite", () => {
  const plan = item({ exercise: "liegestuetze", from: 8, to: 12 });
  expect(adviceLines(adviceFor(trained("liegestuetze", three(9)), plan, NOW)!, plan)).toEqual(["3 × 10 Wdh."]);
  expect(adviceLines(adviceFor(history(three(8)), item(), NOW)!, item())).toEqual(["Startgewicht finden", "3 × 6–8 Wdh."]);
  const split = item({ exercise: "ausfallschritt-zurueck", from: 8, to: 12 });
  expect(adviceLines({ kind: "reps", reps: 10, why: "" }, split)).toEqual(["3 × 10 Wdh. je Seite"]);
});

test("die schwerere Variante ist eine andere Übung und bekommt keine Sätze von dieser", () => {
  expect(adviceLines({ kind: "variant", why: "" }, item())).toEqual(["Schwerere Variante"]);
});
