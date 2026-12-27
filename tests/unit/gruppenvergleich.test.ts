import { expect, test } from "vitest";
import { type MemberValues, cardsOf } from "../../freigaben/gruppenvergleich";

// Erfundene Werte.
const TODAY = "2026-01-15";
const [ME, JONA, MIKA] = [{ id: "me", username: "lea" }, { id: "jona", username: "jona" }, { id: "mika", username: "mika" }];
const people = [JONA, ME, MIKA];
const card = (metric: string, values: MemberValues[]) => cardsOf([metric as "steps"], people, values, "me", TODAY)[0]!.rows.map(({ name, value, detail }) => [name, value, detail]);

test("Schritte: höchster Schnitt oben, ohne Wert zuletzt und nie 0", () => {
  const values = [{ id: "me", steps: { days: 30, average: 5400 } }, { id: "jona", steps: { days: 0, average: null } }, { id: "mika", steps: { days: 12, average: 10_200 } }];
  expect(card("steps", values)).toEqual([["mika", "10.200", "Schnitt aus 12 Tagen"], ["Du", "5.400", "Schnitt aus 30 Tagen"], ["jona", "keine Angabe", undefined]]);
});

test("unter sieben Tagen gibt es keinen Schnitt, nur die Zahl der Tage", () => {
  const values = [{ id: "me", steps: { days: 1, average: null } }, { id: "jona", steps: { days: 2, average: null } }, { id: "mika", steps: { days: 7, average: 0 } }];
  expect(card("steps", values)).toEqual([["mika", "0", "Schnitt aus 7 Tagen"], ["Du", "Noch kein Schnitt", "1 Tag mit Wert, nötig sind 7"], ["jona", "Noch kein Schnitt", "2 Tage mit Wert, nötig sind 7"]]);
});

test("keine Rangliste bei Schlaf, Puls, HRV und Gewicht: Du zuerst, dann wie in der Gruppe", () => {
  expect(card("sleep_minutes", [{ id: "me", sleep_minutes: { days: 9, average: 400 } }, { id: "jona", sleep_minutes: { days: 9, average: 480 } }, { id: "mika", sleep_minutes: { days: 9, average: 300 } }]).map(([name, value]) => [name, value]))
    .toEqual([["Du", "6 Std. 40 Min."], ["jona", "8 Std. 0 Min."], ["mika", "5 Std. 0 Min."]]);
  expect(card("resting_hr", [{ id: "me", resting_hr: { days: 9, average: 61 } }, { id: "mika", resting_hr: { days: 9, average: 50 } }]).map(([name, value]) => [name, value])).toEqual([["Du", "61 Schläge/min"], ["mika", "50 Schläge/min"]]);
  expect(card("weight", [{ id: "me", weight: { value: 71, day: "2026-01-14" } }, { id: "jona", weight: { value: 82.4, day: "2025-03-02" } }, { id: "mika", weight: null }]))
    .toEqual([["Du", "71,0 kg", "am 14. Januar"], ["jona", "82,4 kg", "am 2. März 2025"], ["mika", "keine Angabe", undefined]]);
});

test("Gym: diese Woche entscheidet, bei Gleichstand der Schnitt, 0 ist eine Angabe", () => {
  const values = [{ id: "me", gym: { week: 2, average: 1.3 } }, { id: "jona", gym: { week: 2, average: 3 } }, { id: "mika", gym: { week: 0, average: 4 } }];
  expect(card("gym", values)).toEqual([["jona", "2 Tage", "diese Woche, sonst 3 je Woche"], ["Du", "2 Tage", "diese Woche, sonst 1,3 je Woche"], ["mika", "0 Tage", "diese Woche, sonst 4 je Woche"]]);
  expect(card("gym", [{ id: "me", gym: null }, { id: "mika", gym: { week: 1, average: 0 } }])).toEqual([["mika", "1 Tag", "diese Woche, sonst 0 je Woche"], ["Du", "keine Angabe", undefined]]);
});

test("nur Mitglieder, für die beide Antworten passen, und nur vereinbarte Messwerte", () => {
  // Zwischen den beiden Abfragen kann jemand ausgetreten oder beigetreten sein.
  expect(card("steps", [{ id: "me", steps: { days: 8, average: 100 } }, { id: "neu", steps: { days: 3, average: 900 } }])).toEqual([["Du", "100", "Schnitt aus 8 Tagen"]]);
  expect(cardsOf(["steps", "gym"], people, [], "me", TODAY).map(({ metric, rows }) => [metric, rows])).toEqual([["steps", []], ["gym", []]]);
});
