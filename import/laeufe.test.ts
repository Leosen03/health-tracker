import { expect, test } from "vitest";
import { type Known, idOf, parseRoute, planRoutes } from "./laeufe";
import type { Route } from "./strecken";

// Alles erfunden.
const NOW = new Date("2026-03-20T12:00:00Z");
const [A, B] = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"];
const route = (change: Partial<Route> = {}): Route => ({ startedAt: "2026-03-10T17:00:00.000Z", seconds: 1800, meters: 5000, climb: 40, points: [[0, 0, 0, 0], [0, 2500, 2500, 900], [0, 0, 5000, 1800]], ...change });
const known = (change: Partial<Known> = {}): Known => ({ id: A, startedAt: "2026-03-10T17:05:00Z", seconds: 1800, distance: null, ...change });

test("ein echter Lauf kommt durch, alles andere nicht, vor allem keine Koordinaten", () => {
  expect(parseRoute(route(), NOW)).toEqual(route());
  expect(parseRoute(route({ climb: null }), NOW)).not.toBeNull();
  const bad: unknown[] = [
    null, "x", {}, route({ startedAt: "nie" }), route({ startedAt: "2027-01-01T00:00:00Z" }), route({ seconds: 0 }), route({ meters: 50 }), route({ meters: 100_001 }), route({ climb: -1 }),
    route({ points: [] }), route({ points: Array(300).fill([0, 0, 0, 0]) }),
    route({ points: [[10.123456, 50.123456, 0, 0], [10.2, 50.2, 5000, 1800]] }),
    route({ points: [[10, 50, 0, 0], [10, 50, 5000, 1800]] }), // Der Start ist immer 0.
    route({ points: [[0, 0, 0, 0], [0, 3000, 2500, 900]] }), // Weiter weg als gelaufen.
    route({ points: [[0, 0, 0, 0], [0, 100, 100, 50], [0, 0, 50, 60]] }), route({ points: [[0, 0, 0, 0], [0, 100, 100, 50], [0, 0, 200, 40]] }),
    route({ points: [[0, 0, 0, 0], [0, 100, 6000, 50]] }), route({ points: [[0, 0, 0]] as never }),
  ];
  for (const one of bad) expect(parseRoute(one, NOW), JSON.stringify(one)).toBeNull();
});

test("die Kennung hängt nur an Person und Beginn", () => {
  expect(idOf(A, route().startedAt)).toBe(idOf(A, route().startedAt));
  expect(idOf(A, route().startedAt)).not.toBe(idOf(B, route().startedAt));
  expect(idOf(A, route().startedAt)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("ein eingetragener Lauf bekommt seine Strecke und entsteht nicht noch einmal", () => {
  const matched = (one: Known) => !planRoutes(A, [route()], [one])[0]!.isNew;
  expect(matched(known())).toBe(true);
  // Abends nachgetragen: Dauer und Strecke passen.
  expect(matched(known({ startedAt: "2026-03-10T20:30:00Z", seconds: 1740, distance: 5200 }))).toBe(true);
  expect(matched(known({ startedAt: "2026-03-10T20:30:00Z", seconds: 1740 }))).toBe(false);
  expect(matched(known({ startedAt: "2026-03-10T20:30:00Z", distance: 9000 }))).toBe(false);
  expect(matched(known({ startedAt: "2026-03-12T17:00:00Z", distance: 5000 }))).toBe(false);
});

test("kein Lauf bekommt zwei Strecken, und ein früherer Import behält seinen", () => {
  const second = route({ startedAt: "2026-03-10T17:10:00.000Z" });
  expect(planRoutes(A, [route(), second], [known()]).map(({ isNew }) => isNew)).toEqual([false, true]);
  const again = planRoutes(A, [route(), second], [known({ id: idOf(A, second.startedAt), startedAt: second.startedAt })]);
  expect(again.map(({ id, isNew }) => [id, isNew])).toEqual([[idOf(A, route().startedAt), true], [idOf(A, second.startedAt), false]]);
  expect(planRoutes(A, [route(), route()], [])).toHaveLength(1);
});
