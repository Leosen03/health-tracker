/** Macht aus der GPS-Datei eines Laufs nur seine Form. Läuft im Browser: Längen- und Breitengrade verlassen das Gerät nie. */

/** Meter nach Osten und Norden ab dem Start, dazu gelaufene Meter und Sekunden ohne Pausen. */
export type RoutePoint = [east: number, north: number, meters: number, seconds: number];
import type { Pulse } from "../training/puls";

export type Route = { startedAt: string; timeZone: string; seconds: number; meters: number; /** Höhenmeter bergauf. `null` heißt: keine Höhe in der Datei. */ climb: number | null; points: RoutePoint[]; /** Nur, wenn die Uhr ihn durchgehend gemessen hat. */ pulse?: Pulse };
export type Pause = [from: number, to: number];

/** So viele Punkte reichen für eine glatte Linie auf dem Handy. */
export const MOST_POINTS = 240;
const LEAST_METERS = 100, LEAST_POINTS = 10;
/** Schneller ist kein Mensch, dann ist der Punkt ein Messfehler. */
const FASTEST = 12;
/** So ungenau darf ein Punkt nach Angabe der Uhr sein, in Metern. */
const BLURRED = 50;
/** Nennt der Export keine Pausen: Steht die Aufzeichnung so lange still und kaum jemand hat sich bewegt, war es eine. */
const PAUSE = 20, STANDING = 0.5;
/** Kleinere Schwankungen der Höhe sind Rauschen und kein Anstieg. */
const BUMP = 3;
const EARTH = 6_371_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

type Fix = { lat: number; lon: number; height: number | null; time: number };

function* fixesOf(gpx: string): Generator<Fix> {
  for (const [, attributes, body] of gpx.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const read = (name: string) => Number(attributes!.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1] ?? NaN);
    const inside = (name: string) => Number(body!.match(new RegExp(`<${name}>([^<]+)<`))?.[1] ?? NaN);
    const height = inside("ele");
    const fix = { lat: read("lat"), lon: read("lon"), height: Number.isNaN(height) ? null : height, time: Date.parse(body!.match(/<time>([^<]+)</)?.[1] ?? "") };
    if (Math.abs(fix.lat) <= 90 && Math.abs(fix.lon) <= 180 && !Number.isNaN(fix.time) && !(inside("hAcc") > BLURRED)) yield fix;
  }
}

/** Meter nach Osten und Norden. Auf der Länge eines Laufs ist die Erde flach genug, und über die Datumsgrenze geht es den kurzen Weg. */
const away = (from: Fix, to: Fix) => [radians(((to.lon - from.lon + 540) % 360) - 180) * Math.cos(radians(from.lat)) * EARTH, radians(to.lat - from.lat) * EARTH] as const;
const tooFast = (from: Fix, to: Fix) => Math.hypot(...away(from, to)) / ((to.time - from.time) / 1000) > FASTEST;

/** Alle Dateien eines Laufs als eine Strecke. `null`, wenn nichts Brauchbares darin steht. */
export function routeOf(gpx: string[], pauses: Pause[] = [], timeZone = "Europe/Berlin"): (Route & { /** Mit allen Pausen, in Millisekunden. */ endedAt: number }) | null {
  const fixes = gpx.flatMap((text) => [...fixesOf(text)]).sort((a, b) => a.time - b.time).filter(({ time }, index, all) => time !== all[index - 1]?.time);
  // Der erste Punkt liegt oft daneben, bevor das Signal steht. Alles hinge an ihm, deshalb muss er zum nächsten passen.
  while (fixes.length > 1 && tooFast(fixes[0]!, fixes[1]!)) fixes.shift();
  const first = fixes[0];
  let [meters, climb, low, rested, after] = [0, 0, Infinity, 0, false];
  let last = first;
  const all: RoutePoint[] = [];
  for (const fix of fixes) {
    if (pauses.some(([from, to]) => fix.time > from && fix.time < to)) {
      after = true;
      continue;
    }
    if (fix !== first && !after && tooFast(last!, fix)) continue;
    const [east, north] = away(first!, fix);
    const step = Math.hypot(...away(last!, fix));
    const gap = (fix.time - last!.time) / 1000;
    const paused = pauses.length ? pauses.reduce((sum, [from, to]) => sum + Math.max(Math.min(to, fix.time) - Math.max(from, last!.time), 0) / 1000, 0) : gap >= PAUSE && step / gap < STANDING ? gap : 0;
    rested += Math.min(paused, gap);
    // Was in einer Pause gegangen wurde, zählt nicht zur Strecke.
    if (!after) meters += step;
    after = false;
    last = fix;
    all.push([east, north, meters, (fix.time - first!.time) / 1000 - rested]);
    if (fix.height !== null) {
      if (fix.height < low) low = fix.height;
      else if (fix.height - low >= BUMP) {
        climb += fix.height - low;
        low = fix.height;
      }
    }
  }
  if (!first || all.length < LEAST_POINTS || meters < LEAST_METERS) return null;
  return { endedAt: last!.time, startedAt: new Date(first.time).toISOString(), timeZone, seconds: Math.round(all.at(-1)![3]), meters: Math.round(meters), climb: low === Infinity ? null : Math.round(climb), points: thin(all, meters) };
}

type Span = Pick<Route, "startedAt" | "seconds">;
/** Laufen zwei Aufzeichnungen mindestens die halbe Zeit gleichzeitig, ist es derselbe Lauf. */
export function isAtOnce(a: Span, b: Span) {
  const [from, to] = [Date.parse(a.startedAt), Date.parse(b.startedAt)];
  return Math.min(from + a.seconds * 1000, to + b.seconds * 1000) - Math.max(from, to) >= Math.min(a.seconds, b.seconds) * 500;
}

/** Haben Uhr und eine andere App denselben Lauf aufgezeichnet, zählt die Uhr, sonst die längere Strecke. */
export function withoutDoubles(routes: (Route & { watch: boolean })[]): Route[] {
  const kept: Route[] = [];
  for (const { startedAt, timeZone, seconds, meters, climb, points, pulse } of routes.toSorted((a, b) => Number(b.watch) - Number(a.watch) || b.meters - a.meters)) {
    if (!kept.some((one) => isAtOnce(one, { startedAt, seconds }))) kept.push({ startedAt, timeZone, seconds, meters, climb, points, ...(pulse && { pulse }) });
  }
  return kept.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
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
