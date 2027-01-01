import { expect, test } from "vitest";
import { type Days, SPAN, addSpark, beadsOf, goalOf, nextOf, sparks, streakOf } from "./funken";
import { shiftDay } from "./rechnen";

const TODAY = "2026-10-27"; // Zwei Tage nach der Zeitumstellung.
/** Ein Zeichen je Tag, heute zuletzt: x ist voll, o hat zwei Funken, . keinen. */
function from(line: string): Days {
  const days: Days = new Map();
  [...line].forEach((mark, index) => sparks.slice(0, mark === "x" ? 3 : mark === "o" ? 2 : 0).forEach((spark) => addSpark(days, shiftDay(TODAY, index + 1 - line.length), spark)));
  return days;
}

test.each([
  ["", 0], [".", 0], ["x", 1], ["o", 0], ["xxx", 3],
  ["xxo", 2], // Heute ist noch Zeit.
  ["xx.xx", 4], ["xxoxx", 4], // Ein Pausentag ist frei.
  ["xx..xx", 2], ["xx.x.xx", 3], // Zwei in einer Woche nicht.
  ["xx.xxxxxx.xx", 10], // Nach sechs vollen Tagen ist wieder einer frei.
  ["xx.xxxxx.xx", 7],
  [".xx", 2], ["xx.", 2], ["xx..", 2], ["xx...", 0],
])("Serie %s zählt %i", (line, count) => {
  expect(streakOf(from(line), TODAY)).toMatchObject({ count, more: false });
});

test("am ältesten geladenen Tag endet das Zählen, nicht die Serie", () => {
  expect(streakOf(from("x".repeat(SPAN + 20)), TODAY)).toMatchObject({ count: SPAN, more: true });
  expect(streakOf(from(`${"x".repeat(SPAN + 20)}.`), TODAY)).toMatchObject({ count: SPAN - 1, more: true });
  expect(streakOf(from("xxxxxx.".repeat(30)), TODAY).more).toBe(true);
});

test("nach einem Pausentag ist der nächste erst eine Woche später frei", () => {
  expect(streakOf(from("xxxxx"), TODAY).pauseFrom).toBeNull();
  const days = from("xxxxx.xxx.");
  const { pauseFrom } = streakOf(days, TODAY);
  expect(pauseFrom).toBe(shiftDay(TODAY, 3));
  // Genau ab diesem Tag hält die Serie eine Pause aus, am Tag davor nicht.
  const after = (pause: string) => {
    const all: Days = new Map(days);
    for (let day = TODAY; day <= shiftDay(pause, 1); day = shiftDay(day, 1)) if (day !== pause) sparks.slice(0, 3).forEach((spark) => addSpark(all, day, spark));
    return streakOf(all, shiftDay(pause, 1)).count;
  };
  expect(after(pauseFrom!)).toBe(12);
  expect(after(shiftDay(pauseFrom!, -1))).toBeLessThan(8);
});

test("das nächste Ziel", () => {
  expect(goalOf(0)).toEqual({ at: 3, missing: 3 });
  expect(goalOf(3)).toEqual({ at: 7, missing: 4 });
  expect(goalOf(100)).toBeNull();
});

test("die Kette zeigt sieben Tage und doppelte Einträge nur einmal", () => {
  const days = from("x.o");
  addSpark(days, TODAY, "diary");
  const beads = beadsOf(days, TODAY);
  expect(beads.map(({ found, full }) => [found.length, full])).toEqual([[0, false], [0, false], [0, false], [0, false], [3, true], [0, false], [2, false]]);
  expect(beads.at(-1)!.day).toBe(TODAY);
});

test("vorgeschlagen wird, was noch fehlt, und keine Gewohnheit, wenn es keine gibt", () => {
  expect(nextOf(new Set(), true)).toBe("diary");
  expect(nextOf(new Set(["diary", "water", "food"]), true)).toBe("habit");
  expect(nextOf(new Set(["diary", "water", "food"]), false)).toBe("move");
  expect(nextOf(new Set(sparks), true)).toBeNull();
});
