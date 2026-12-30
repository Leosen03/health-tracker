import { describe, expect, test } from "vitest";
import { FACE, SUMMIT, pointAt, spread } from "./berg";
import { type Challenge, type Walker, amount, goalOf, headline, isOver, outcome, ranking, remaining, timing, titleOf } from "./challenge";

const walker = (username: string, value: number | null, me = false): Walker => ({ id: username, username, picture: null, me, value });
const four = [walker("ida", 52_400), walker("mira", 46_100), walker("lea", 43_800, true), walker("tom", 31_200)];
const race = (change: Partial<Challenge> = {}): Challenge => ({ id: "1", group: "2", group_name: "Lauftreff", kind: "race", metric: "steps", start: "2026-01-12", days: 7, goal: 70_000, joined: true, may_delete: true, people: four, ...change });
const TODAY = "2026-01-16"; // Der letzte Tag ist der 18.

test("Zeit bis zum Ende", () => {
  expect(["2026-01-16", "2026-01-17", "2026-01-18", "2026-01-19"].map((day) => timing(race(), day))).toEqual(["noch 2 Tage", "endet morgen", "endet heute", "beendet am 18. Januar"]);
  expect([isOver(race(), "2026-01-18"), isOver(race(), "2026-01-19")]).toEqual([false, true]);
  expect(timing(race({ start: "2026-03-25" }), "2026-03-28")).toBe("noch 3 Tage"); // Dazwischen wird die Uhr umgestellt.
});

test("Name je nach Art, Dauer und Personen", () => {
  expect([7, 14, 30].map((days) => titleOf(race({ days })))).toEqual(["Wochenrennen", "Rennen über 2 Wochen", "Rennen über 30 Tage"]);
  expect([1, 2, 3, 4].map((count) => titleOf(race({ kind: "together", people: four.slice(0, count) })))).toEqual(["Gemeinsamer Gipfel", "Gipfel zu zweit", "Gipfel zu dritt", "Gipfel zu viert"]);
});

test("gleiche Werte teilen sich den Platz, ohne Wert steht man unten", () => {
  expect(ranking([walker("a", null), walker("b", 5), walker("c", 9), walker("d", 9)]).map(({ username, place }) => `${place} ${username}`)).toEqual(["1 c", "1 d", "3 b", "4 a"]);
});

describe("Text auf dem Bild", () => {
  const line = (challenge: Challenge, today = TODAY) => Object.values(headline(challenge, today)).join(" | ");
  test("Rennen", () => {
    expect(line(race())).toBe("Du bist auf Platz | 3 | 2.300 Schritte bis mira");
    expect(line(race({ people: [walker("ich", 900, true), walker("tom", null)] }))).toBe("Du bist auf Platz | 1 | 900 Schritte vor tom");
    expect(line(race({ people: [walker("ich", 900, true), walker("tom", 900)] }))).toBe("Du bist auf Platz | 1 | Gleichauf mit tom");
    expect(line(race({ people: [walker("ich", 900, true)] }))).toBe("Du bist auf Platz | 1 | 900 Schritte");
    expect(line(race({ people: [walker("ich", null, true), walker("tom", 900)] }))).toBe("Los geht’s | Start | Dein erster Wert fehlt noch");
    expect(line(race(), "2026-02-01")).toBe("Am Ende Platz | 3 | 2.300 Schritte bis mira");
    expect(line(race({ goal: 40_000 }))).toBe("Gipfel erreicht, Platz | 3 | 2.300 Schritte bis mira");
    expect(line(race({ people: [walker("ich", 0, true), walker("tom", null)] }))).toBe("Du bist auf Platz | 1 | tom hat noch keinen Wert");
    expect(line(race({ metric: "gym", goal: 3, people: [walker("ich", 1, true), walker("tom", 2)] }))).toBe("Du bist auf Platz | 2 | 1 Tag im Gym bis tom");
  });
  test("zusammen", () => {
    expect(line(race({ kind: "together", goal: 250_000 }))).toBe("Bisher zusammen | 173.500 | von 250.000 Schritten");
    expect(line(race({ kind: "together", goal: 100_000 }))).toBe("Gipfel erreicht | 173.500 | von 100.000 Schritten");
    expect(line(race({ kind: "together", goal: 250_000 }), "2026-02-01")).toBe("Am Ende zusammen | 173.500 | von 250.000 Schritten");
    expect(line(race({ kind: "together", metric: "gym", goal: 12, people: [walker("ich", 3, true)] }))).toBe("Bisher zusammen | 3 Tage | von 12 Tagen im Gym");
    // Kurz vor dem Ziel steht noch nicht das Ziel da.
    expect(line(race({ kind: "together", metric: "sleep_minutes", goal: 13_440, people: [walker("ich", 13_420, true)] }))).toBe("Bisher zusammen | 223 Std. | von 224 Std. Schlaf");
  });
  test("ohne Teilnahme steht dort nur das Ziel", () => {
    const people = four.map(({ id, username, picture, me }) => ({ id, username, picture, me }));
    expect(line(race({ joined: false, people }))).toBe("Ziel für jede Person | 70.000 | Schritte");
    expect(line(race({ joined: false, people, kind: "together", metric: "sleep_minutes", goal: 13_440 }))).toBe("Ziel für alle zusammen | 224 Std. | Schlaf");
  });
});

test("was noch fehlt, auf alle verteilt", () => {
  const together = race({ kind: "together", goal: 250_000 });
  expect(remaining(together, TODAY)).toEqual({ big: "76.500", detail: "Das sind etwa 6.400 Schritte pro Person und Tag." });
  expect(remaining({ ...together, goal: 100_000 }, TODAY)).toBeNull();
  expect(remaining(together, "2026-01-19")).toBeNull();
  expect(remaining({ ...together, metric: "sleep_minutes", goal: 200_000 }, TODAY)?.detail).toBeUndefined();
});

test("am ersten Tag steht dort dasselbe wie beim Starten", () => {
  const people = [walker("ich", null, true), walker("tom", null)];
  expect(remaining(race({ kind: "together", goal: goalOf("together", "steps", 7, 10_000, 2), people }), "2026-01-12")?.detail).toBe("Das sind etwa 10.000 Schritte pro Person und Tag.");
});

test("Ergebnis für die Liste der beendeten", () => {
  expect(outcome(race())).toBe("Platz 3");
  expect(outcome(race({ kind: "together", goal: 250_000 }))).toBe("69 %");
  expect(outcome(race({ kind: "together", goal: 100_000 }))).toBe("Gipfel erreicht");
  expect(outcome(race({ joined: false }))).toBeUndefined();
  expect(outcome(race({ people: [walker("ich", null, true)] }))).toBeUndefined();
});

test("Ziele und Mengen", () => {
  expect(goalOf("race", "steps", 7, 10_000, 4)).toBe(70_000);
  expect(goalOf("together", "steps", 7, 10_000, 4)).toBe(280_000);
  expect(goalOf("race", "gym", 30, 3, 2)).toBe(13);
  expect([amount("gym", 1), amount("gym", 2), amount("sleep_minutes", 435), amount("sleep_minutes", 3_000)]).toEqual(["1 Tag", "2 Tage", "7 Std. 15 Min.", "50 Std."]);
});

describe("Berg", () => {
  test("der Weg beginnt unten, endet am Gipfel und steigt immer", () => {
    expect(pointAt(0)).toEqual({ x: 14, y: 286 });
    expect(pointAt(1).x).toBeCloseTo(SUMMIT.x);
    expect(pointAt(7).y).toBeCloseTo(SUMMIT.y);
    for (let share = 0; share < 1; share += 0.05) expect(pointAt(share + 0.05).y).toBeLessThanOrEqual(pointAt(share).y);
  });
  test("niemand verdeckt jemanden, auch wenn alle gleich weit sind", () => {
    const cases = [[0, 0, 0, 0], [1, 1, 1, 1], [0.5, 0.5, 0.5, 0.5], ...Array.from({ length: 200 }, (_, index) => [index / 200, index / 195, index / 190, index / 210])];
    for (const shares of cases) {
      const faces = spread(shares.map((share, index) => ({ me: index === 2, share })));
      for (const [index, a] of faces.entries()) for (const b of faces.slice(index + 1)) {
        expect(Math.hypot(a.face.x - b.face.x, a.face.y - b.face.y), String(shares)).toBeGreaterThanOrEqual((FACE[a.me ? "me" : "other"] + FACE[b.me ? "me" : "other"]) / 2);
      }
    }
  });
});
