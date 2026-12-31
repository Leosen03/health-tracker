import { createHash } from "node:crypto";
import { DISTANCE } from "../training/eingabe";
import { MOST_POINTS, type Route, type RoutePoint } from "./strecken";

/** So lange darf ein Training höchstens dauern, wie in der Datenbank. */
const LONGEST = 43_200;
const DAY = 86_400_000;

export type Known = { id: string; startedAt: string; seconds: number; distance: number | null };
export type Plan = { id: string; route: Route; isNew: boolean };

const isWhole = (value: unknown, low: number, high: number): value is number => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

/** Prüft, was der Browser schickt. `null` heißt: Das ist kein möglicher Lauf. Nur ganze Meter ab dem Start kommen durch, also nie ein Ort. */
export function parseRoute(input: unknown, now: Date): Route | null {
  const { startedAt, seconds, meters, climb, points } = (typeof input === "object" && input !== null ? input : {}) as Partial<Route>;
  const start = typeof startedAt === "string" ? Date.parse(startedAt) : NaN;
  if (!(start >= Date.UTC(2000, 0, 1) && start <= now.getTime())) return null;
  if (!isWhole(seconds, 1, LONGEST) || !isWhole(meters, DISTANCE.least, DISTANCE.most) || !(climb === null || isWhole(climb, 0, 10_000))) return null;
  if (!Array.isArray(points) || points.length < 2 || points.length > MOST_POINTS + 2) return null;
  let [far, late] = [0, 0];
  for (const [index, point] of points.entries()) {
    if (!Array.isArray(point) || point.length !== 4) return null;
    const [east, north, run, time] = point as RoutePoint;
    // Niemand ist weiter vom Start weg, als er gelaufen ist. Zwei Meter Luft fürs Runden.
    if (!isWhole(run, far, meters) || !isWhole(time, late, seconds) || !isWhole(east, -run - 2, run + 2) || !isWhole(north, -run - 2, run + 2)) return null;
    if (index === 0 && (east || north || run || time)) return null;
    [far, late] = [run, time];
  }
  return { startedAt: new Date(start).toISOString(), seconds, meters, climb, points: points as RoutePoint[] };
}

/** Dieselbe Person und derselbe Beginn ergeben immer dieselbe Kennung. Noch einmal laden legt deshalb nichts doppelt an. */
export function idOf(person: string, startedAt: string) {
  const hash = createHash("sha256").update(`${person} ${startedAt}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

/** Ist das derselbe Lauf? Von Hand steht oft nur ungefähr, wann er begann und wie lang er war. */
function isSame({ startedAt, seconds, distance }: Known, route: Route) {
  const [a, b] = [Date.parse(startedAt), Date.parse(route.startedAt)];
  const shared = Math.min(a + seconds * 1000, b + route.seconds * 1000) - Math.max(a, b);
  if (shared >= (Math.min(seconds, route.seconds) * 1000) / 2) return true;
  const near = (one: number, other: number) => Math.abs(one - other) <= 0.15 * Math.max(one, other);
  return distance !== null && Math.abs(a - b) < DAY / 2 && near(seconds, route.seconds) && near(distance, route.meters);
}

/** Ordnet jede Strecke einem Lauf zu, der schon da ist, oder einem neuen. Kein Lauf bekommt zwei. */
export function planRoutes(person: string, routes: Route[], known: Known[]): Plan[] {
  const taken = new Set<string>();
  const byStart = new Map(routes.map((route) => [route.startedAt, route]));
  const ids = new Set(known.map(({ id }) => id));
  const own = [...byStart.values()].map((route) => ({ route, id: idOf(person, route.startedAt) }));
  // Zuerst, was ein früherer Import angelegt hat. Sonst nähme ihm ein anderer den Platz weg.
  for (const { id } of own) if (ids.has(id)) taken.add(id);
  return own.map(({ route, id }) => {
    if (ids.has(id)) return { id, route, isNew: false };
    const match = known.find((one) => !taken.has(one.id) && isSame(one, route));
    if (match) taken.add(match.id);
    return { id: match?.id ?? id, route, isNew: !match };
  });
}
