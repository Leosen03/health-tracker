/** Macht aus der GPS-Datei eines Laufs nur seine Form. Läuft im Browser: Längen- und Breitengrade verlassen das Gerät nie. */

/** Meter nach Osten und Norden ab dem Start, dazu gelaufene Meter und Sekunden ohne Pausen. */
export type RoutePoint = [east: number, north: number, meters: number, seconds: number];
export type Route = { startedAt: string; seconds: number; meters: number; /** Höhenmeter bergauf. `null` heißt: keine Höhe in der Datei. */ climb: number | null; points: RoutePoint[] };

/** So viele Punkte reichen für eine glatte Linie auf dem Handy. */
export const MOST_POINTS = 240;
const LEAST_METERS = 100, LEAST_POINTS = 10;
/** Schneller ist kein Mensch, dann ist der Punkt ein Messfehler. */
const FASTEST = 12;
/** Steht die Aufzeichnung so lange still und kaum jemand hat sich bewegt, war es eine Pause. Sie zählt nicht zur Zeit. */
const PAUSE = 20, STANDING = 0.5;
/** Kleinere Schwankungen der Höhe sind Rauschen und kein Anstieg. */
const BUMP = 3;
const EARTH = 6_371_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

type Fix = { lat: number; lon: number; height: number | null; time: number };

function* fixesOf(gpx: string): Generator<Fix> {
  for (const [, attributes, body] of gpx.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const read = (name: string) => Number(attributes!.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1] ?? NaN);
    const height = body!.match(/<ele>([^<]+)</)?.[1];
    const fix = { lat: read("lat"), lon: read("lon"), height: height === undefined || Number.isNaN(Number(height)) ? null : Number(height), time: Date.parse(body!.match(/<time>([^<]+)</)?.[1] ?? "") };
    if (Math.abs(fix.lat) <= 90 && Math.abs(fix.lon) <= 180 && !Number.isNaN(fix.time)) yield fix;
  }
}

/** `null`, wenn die Datei keine brauchbare Strecke enthält. */
export function routeOf(gpx: string): Route | null {
  let first: Fix | undefined, last: { east: number; north: number; time: number } | undefined;
  let [meters, climb, low, paused] = [0, 0, Infinity, 0];
  const all: RoutePoint[] = [];
  for (const { lat, lon, height, time } of fixesOf(gpx)) {
    first ??= { lat, lon, height, time };
    // Auf der Länge eines Laufs ist die Erde flach genug. Über die Datumsgrenze geht es den kurzen Weg.
    const turn = ((lon - first.lon + 540) % 360) - 180;
    const [east, north] = [radians(turn) * Math.cos(radians(first.lat)) * EARTH, radians(lat - first.lat) * EARTH];
    const step = last ? Math.hypot(east - last.east, north - last.north) : 0;
    if (last && (time <= last.time || step / ((time - last.time) / 1000) > FASTEST)) continue;
    const gap = last ? (time - last.time) / 1000 : 0;
    if (gap >= PAUSE && step / gap < STANDING) paused += gap;
    meters += step;
    last = { east, north, time };
    all.push([east, north, meters, (time - first.time) / 1000 - paused]);
    if (height !== null) {
      if (height < low) low = height;
      else if (height - low >= BUMP) {
        climb += height - low;
        low = height;
      }
    }
  }
  if (!first || all.length < LEAST_POINTS || meters < LEAST_METERS) return null;
  return { startedAt: new Date(first.time).toISOString(), seconds: Math.round(all.at(-1)![3]), meters: Math.round(meters), climb: low === Infinity ? null : Math.round(climb), points: thin(all, meters) };
}

/** Gleichmäßig verteilte Punkte, Start und Ziel bleiben. Ganze Meter und Sekunden genügen. */
function thin(all: RoutePoint[], meters: number): RoutePoint[] {
  const gap = meters / (MOST_POINTS - 1);
  let next = 0;
  const kept = all.filter((point, index) => {
    if (index < all.length - 1 && point[2] < next) return false;
    next = (Math.floor(point[2] / gap) + 1) * gap;
    return true;
  });
  return kept.map((point) => point.map((value) => Math.round(value) + 0) as RoutePoint);
}

/** Sekunden für jeden ganzen Kilometer. Der angefangene letzte fehlt, er wäre nicht vergleichbar. */
export function splitsOf(points: RoutePoint[]): number[] {
  const splits: number[] = [];
  let before = 0;
  for (let index = 1; index < points.length; index++) {
    const [, , from, start] = points[index - 1]!, [, , to, end] = points[index]!;
    for (let mark = (splits.length + 1) * 1000; to > from && mark <= to; mark += 1000) {
      const at = start + ((mark - from) / (to - from)) * (end - start);
      splits.push(Math.round(at - before));
      before = at;
    }
  }
  return splits;
}
