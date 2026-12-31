import { expect, test } from "vitest";
import { MOST_POINTS, type Pause, type Route, routeOf, splitsOf, withoutDoubles } from "./strecken";

const routeOf1 = (text: string, pauses?: Pause[]) => routeOf([text], pauses);

// Erfundene Läufe mitten im Atlantik.
const START = Date.parse("2026-03-10T17:00:00Z");
/** Ein Breitengrad sind mit dem Erdradius der App 111.195 m. */
const METER = 1 / 111_194.93;
type Fix = { north?: number; east?: number; ele?: number; at: number };
const gpx = (fixes: Fix[], lon = -40) => `<?xml version="1.0"?><gpx><trk><trkseg>${fixes.map(({ north = 0, east = 0, ele, at }) => `<trkpt lon="${lon + east * METER}" lat="${north * METER}">${ele === undefined ? "" : `<ele>${ele}</ele>`}<time>${new Date(START + at * 1000).toISOString()}</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
const straight = (meters: number, speed = 3) => Array.from({ length: Math.floor(meters / speed) + 1 }, (_, at): Fix => ({ north: at * speed, at }));

test("Länge, Zeit und Form ab dem Start, nach Norden oben", () => {
  const route = routeOf1(gpx(straight(3000)))!;
  expect(route).toMatchObject({ startedAt: "2026-03-10T17:00:00.000Z", seconds: 1000, meters: 3000, climb: null });
  expect(route.points[0]).toEqual([0, 0, 0, 0]);
  expect(route.points.at(-1)).toEqual([0, 3000, 3000, 1000]);
  expect(route.points.length).toBeLessThanOrEqual(MOST_POINTS + 1);
  expect(route.points.length).toBeGreaterThan(MOST_POINTS / 2);
});

test("keine Koordinate bleibt übrig: derselbe Lauf an einem anderen Ort ergibt dasselbe", () => {
  expect(routeOf1(gpx(straight(2000), -40))).toEqual(routeOf1(gpx(straight(2000), 100)));
});

test("Messfehler, rückwärts laufende Uhr und unlesbare Punkte fallen weg", () => {
  const fixes = straight(600);
  fixes.splice(50, 0, { north: 9000, at: 149.5 / 3 });
  fixes.splice(80, 0, { north: 240, at: 10 });
  const text = gpx(fixes).replace("</trkseg>", '<trkpt lat="x" lon="1"><time>nie</time></trkpt></trkseg>');
  expect(routeOf1(text)).toMatchObject({ meters: 600, seconds: 200 });
});

test("eine Pause zählt nicht zur Zeit, ein Tunnel ohne Empfang schon", () => {
  const rest = (gap: number, jump: number) => [...straight(300), ...straight(300).map(({ north, at }) => ({ north: 300 + jump + north!, at: 100 + gap + at }))];
  expect(routeOf1(gpx(rest(300, 3)))).toMatchObject({ seconds: 200, meters: 603 });
  expect(routeOf1(gpx(rest(60, 180)))).toMatchObject({ seconds: 260, meters: 780 });
});

test("über die Datumsgrenze geht es den kurzen Weg", () => {
  const fixes = Array.from({ length: 101 }, (_, at): Fix => ({ east: at * 3, at }));
  expect(routeOf1(gpx(fixes, 179.999).replace(/lon="(18\d[^"]*)"/g, (_, lon) => `lon="${Number(lon) - 360}"`))!.meters).toBe(300);
});

test("Anstieg zählt nur bergauf und ohne Rauschen", () => {
  const climb = (heights: (at: number) => number) => routeOf1(gpx(straight(600).map((fix) => ({ ...fix, ele: heights(fix.at) }))))!.climb;
  expect(climb((at) => 100 + (at % 2))).toBe(0);
  expect(climb((at) => (at <= 100 ? at / 2 : 100 - at / 2))).toBeGreaterThanOrEqual(47);
  expect(climb((at) => 200 - at / 2)).toBe(0);
});

test("ohne brauchbare Strecke gibt es nichts", () => {
  for (const text of ["", "<gpx></gpx>", gpx(straight(60)), gpx([{ at: 0 }, { north: 500, at: 100 }])]) expect(routeOf1(text)).toBeNull();
});

test("Zeit je Kilometer, der angefangene letzte fehlt", () => {
  expect(splitsOf(routeOf1(gpx(straight(2700)))!.points)).toEqual([333, 333]);
  expect(splitsOf([[0, 0, 0, 0], [0, 900, 900, 300], [0, 2100, 2100, 900]])).toEqual([350, 500]);
  expect(splitsOf([[0, 0, 0, 0], [0, 800, 800, 300]])).toEqual([]);
});

test("nennt der Export die Pausen, zählen genau sie, samt den Metern darin", () => {
  // 100 s laufen, 180 s Pause mit 150 m Gehen, 100 s laufen.
  const walk = Array.from({ length: 179 }, (_, at): Fix => ({ north: 300 + ((at + 1) / 180) * 150, at: 101 + at }));
  const fixes = [...straight(300), ...walk, ...straight(300).map(({ north, at }): Fix => ({ north: 450 + north!, at: 280 + at }))];
  const route = routeOf1(gpx(fixes), [[START + 100_000, START + 280_000]])!;
  expect(route.seconds).toBe(200);
  expect(route.meters).toBeGreaterThanOrEqual(598);
  expect(route.meters).toBeLessThanOrEqual(603);
  // Eine offene Pause am Ende zählt auch.
  expect(routeOf1(gpx(straight(600)), [[START + 100_000, Infinity]])).toMatchObject({ seconds: 100, meters: 300 });
});

test("ein erster Punkt weit daneben zählt nicht, ungenaue auch nicht", () => {
  for (const north of [800, 3000, 15_000]) expect(routeOf1(gpx([{ north: -north, at: -1 }, ...straight(3000)]))).toMatchObject({ meters: 3000, seconds: 1000 });
  const blurred = gpx(straight(600)).replace(/(<time>2026-03-10T17:01:00.*?<\/time>)/, "$1<extensions><hAcc>80.5</hAcc></extensions>").replace(/lat="[^"]+"><time>2026-03-10T17:01:00/, 'lat="0.0019"><time>2026-03-10T17:01:00');
  expect(routeOf1(blurred)!.meters).toBe(600);
});

test("mehrere Dateien eines Laufs werden eine Strecke", () => {
  const all = straight(600);
  expect(routeOf([gpx(all.slice(100)), gpx(all.slice(0, 100))])).toEqual(routeOf([gpx(all)]));
});

test("derselbe Lauf aus zwei Apps zählt einmal, die Uhr geht vor", () => {
  const at = (minute: number, meters: number, watch: boolean) => ({ startedAt: new Date(START + minute * 60_000).toISOString(), timeZone: "Europe/Berlin", seconds: 1800, meters, climb: null, points: [], watch });
  expect(withoutDoubles([at(0, 5100, false), at(0.1, 5000, true), at(40, 5000, false)]).map(({ meters }: Route) => meters)).toEqual([5000, 5000]);
  expect(withoutDoubles([at(0, 4000, false), at(1, 5000, false)]).map(({ meters }: Route) => meters)).toEqual([5000]);
});
