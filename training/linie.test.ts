import { expect, test } from "vitest";
import type { RoutePoint } from "../import/strecken";
import { STEPS, lineOf } from "./linie";

// Erfunden: ein Quadrat von 1 km je Seite, erst nach Norden, dann nach Osten.
const square = (paces: number[]): RoutePoint[] => {
  const points: RoutePoint[] = [[0, 0, 0, 0]];
  const ways = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
  ways.forEach(([dx, dy], side) => { for (let step = 0; step < 20; step++) { const [x, y, m, s] = points.at(-1)!; points.push([x + dx * 50, y + dy * 50, m + 50, s + paces[side]!]); } });
  return points;
};

test("Norden ist oben, das Verhältnis bleibt, und der Rand bleibt frei", () => {
  const { start, whole } = lineOf(square([15, 15, 15, 15]), 300, 200, 20);
  expect(start).toEqual([70, 180]);
  const spots = whole.slice(1).split("L").map((spot) => spot.split(" ").map(Number));
  expect([Math.min(...spots.map(([x]) => x!)), Math.max(...spots.map(([x]) => x!)), Math.min(...spots.map(([, y]) => y!)), Math.max(...spots.map(([, y]) => y!))]).toEqual([70, 230, 20, 180]);
});

test("schnelle Stücke sind hell, langsame dunkel, gleichmäßiges Tempo bleibt einfarbig in der Mitte", () => {
  const { parts } = lineOf(square([12, 18, 18, 18]), 300, 200, 20);
  expect(parts[0]!.step).toBe(STEPS - 1);
  expect(parts.at(-1)!.step).toBe(0);
  const even = lineOf(square([15, 15, 15, 15]), 300, 200, 20).parts;
  expect(even).toHaveLength(1);
  expect(even[0]!.step).toBe((STEPS - 1) / 2);
});

test("eine schnurgerade Strecke und nur zwei Punkte gehen auch", () => {
  for (const points of [[[0, 0, 0, 0], [0, 900, 900, 300]], [[0, 0, 0, 0], [0, 0, 200, 60]]] as RoutePoint[][]) expect(JSON.stringify(lineOf(points, 100, 100, 10))).not.toMatch(/null|NaN/);
});
