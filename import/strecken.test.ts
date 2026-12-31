import { expect, test } from "vitest";
import { MOST_POINTS, routeOf, splitsOf } from "./strecken";

// Erfundene Läufe mitten im Atlantik.
const START = Date.parse("2026-03-10T17:00:00Z");
/** Ein Breitengrad sind mit dem Erdradius der App 111.195 m. */
const METER = 1 / 111_194.93;
type Fix = { north?: number; east?: number; ele?: number; at: number };
const gpx = (fixes: Fix[], lon = -40) => `<?xml version="1.0"?><gpx><trk><trkseg>${fixes.map(({ north = 0, east = 0, ele, at }) => `<trkpt lon="${lon + east * METER}" lat="${north * METER}">${ele === undefined ? "" : `<ele>${ele}</ele>`}<time>${new Date(START + at * 1000).toISOString()}</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
const straight = (meters: number, speed = 3) => Array.from({ length: Math.floor(meters / speed) + 1 }, (_, at): Fix => ({ north: at * speed, at }));

test("Länge, Zeit und Form ab dem Start, nach Norden oben", () => {
  const route = routeOf(gpx(straight(3000)))!;
  expect(route).toMatchObject({ startedAt: "2026-03-10T17:00:00.000Z", seconds: 1000, meters: 3000, climb: null });
  expect(route.points[0]).toEqual([0, 0, 0, 0]);
  expect(route.points.at(-1)).toEqual([0, 3000, 3000, 1000]);
  expect(route.points.length).toBeLessThanOrEqual(MOST_POINTS + 1);
  expect(route.points.length).toBeGreaterThan(MOST_POINTS / 2);
});

test("keine Koordinate bleibt übrig: derselbe Lauf an einem anderen Ort ergibt dasselbe", () => {
  expect(routeOf(gpx(straight(2000), -40))).toEqual(routeOf(gpx(straight(2000), 100)));
});

test("Messfehler, rückwärts laufende Uhr und unlesbare Punkte fallen weg", () => {
  const fixes = straight(600);
  fixes.splice(50, 0, { north: 9000, at: 149.5 / 3 });
  fixes.splice(80, 0, { north: 240, at: 10 });
  const text = gpx(fixes).replace("</trkseg>", '<trkpt lat="x" lon="1"><time>nie</time></trkpt></trkseg>');
  expect(routeOf(text)).toMatchObject({ meters: 600, seconds: 200 });
});

test("eine Pause zählt nicht zur Zeit, ein Tunnel ohne Empfang schon", () => {
  const rest = (gap: number, jump: number) => [...straight(300), ...straight(300).map(({ north, at }) => ({ north: 300 + jump + north!, at: 100 + gap + at }))];
  expect(routeOf(gpx(rest(300, 3)))).toMatchObject({ seconds: 200, meters: 603 });
  expect(routeOf(gpx(rest(60, 180)))).toMatchObject({ seconds: 260, meters: 780 });
});

test("über die Datumsgrenze geht es den kurzen Weg", () => {
  const fixes = Array.from({ length: 101 }, (_, at): Fix => ({ east: at * 3, at }));
  expect(routeOf(gpx(fixes, 179.999).replace(/lon="(18\d[^"]*)"/g, (_, lon) => `lon="${Number(lon) - 360}"`))!.meters).toBe(300);
});

test("Anstieg zählt nur bergauf und ohne Rauschen", () => {
  const climb = (heights: (at: number) => number) => routeOf(gpx(straight(600).map((fix) => ({ ...fix, ele: heights(fix.at) }))))!.climb;
  expect(climb((at) => 100 + (at % 2))).toBe(0);
  expect(climb((at) => (at <= 100 ? at / 2 : 100 - at / 2))).toBeGreaterThanOrEqual(47);
  expect(climb((at) => 200 - at / 2)).toBe(0);
});

test("ohne brauchbare Strecke gibt es nichts", () => {
  for (const text of ["", "<gpx></gpx>", gpx(straight(60)), gpx([{ at: 0 }, { north: 500, at: 100 }])]) expect(routeOf(text)).toBeNull();
});

test("Zeit je Kilometer, der angefangene letzte fehlt", () => {
  expect(splitsOf(routeOf(gpx(straight(2700)))!.points)).toEqual([333, 333]);
  expect(splitsOf([[0, 0, 0, 0], [0, 900, 900, 300], [0, 2100, 2100, 900]])).toEqual([350, 500]);
  expect(splitsOf([[0, 0, 0, 0], [0, 800, 800, 300]])).toEqual([]);
});
