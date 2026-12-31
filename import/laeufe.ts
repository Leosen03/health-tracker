import { createHash } from "node:crypto";
import { localDay } from "../diagramme/zeitraum";
import { isTimeZone } from "../tagebuch/zeit";
import { DISTANCE } from "../training/eingabe";
import { isPulse } from "../training/puls";
import { TIME_ZONE } from "./rechnen";
import { MOST_POINTS, type Route, type RoutePoint, isAtOnce } from "./strecken";

/** So lange darf ein Training höchstens dauern, wie in der Datenbank. */
const LONGEST = 43_200;
/** Weiter weg vom Start als hier endet kein Lauf, auch nicht nach einer Fahrt in der Pause. */
const FARTHEST = 2 * DISTANCE.most;
const HOUR = 3_600_000;

/** `drawn` ist der letzte Punkt der gespeicherten Strecke. Fehlt er, hat der Lauf noch keine. */
export type Known = { id: string; startedAt: string; seconds: number; distance: number | null; drawn?: RoutePoint };
export type Plan = { id: string; route: Route; isNew: boolean };

const isWhole = (value: unknown, low: number, high: number): value is number => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

/** Prüft, was der Browser schickt. `null` heißt: Das ist kein möglicher Lauf. Nur ganze Meter ab dem Start kommen durch, also nie ein Ort. */
export function parseRoute(input: unknown, now: Date): Route | null {
  const { startedAt, timeZone, seconds, meters, climb, points, pulse } = (typeof input === "object" && input !== null ? input : {}) as Partial<Route>;
  const start = typeof startedAt === "string" ? Date.parse(startedAt) : NaN;
  if (!(start >= Date.UTC(2000, 0, 1) && start <= now.getTime())) return null;
  if (!isWhole(seconds, 1, LONGEST) || !isWhole(meters, DISTANCE.least, DISTANCE.most) || !(climb === null || isWhole(climb, 0, 10_000))) return null;
  if (!Array.isArray(points) || points.length < 2 || points.length > MOST_POINTS + 2) return null;
  if (pulse !== undefined && !isPulse(pulse)) return null;
  let [far, late] = [0, 0];
  for (const [index, point] of points.entries()) {
    if (!Array.isArray(point) || point.length !== 4) return null;
    const [east, north, run, time] = point as RoutePoint;
    if (!isWhole(run, far, meters) || !isWhole(time, late, seconds) || !isWhole(east, -FARTHEST, FARTHEST) || !isWhole(north, -FARTHEST, FARTHEST)) return null;
    if (index === 0 && (east || north || run || time)) return null;
    [far, late] = [run, time];
  }
  return { startedAt: new Date(start).toISOString(), timeZone: isTimeZone(timeZone) ? timeZone : TIME_ZONE, seconds, meters, climb, points: points as RoutePoint[], ...(pulse && { pulse: { highest: pulse.highest, points: pulse.points } }) };
}

/** Dieselbe Person und derselbe Beginn ergeben immer dieselbe Kennung. Noch einmal laden legt deshalb nichts doppelt an. */
export function idOf(person: string, startedAt: string) {
  const hash = createHash("sha256").update(`${person} ${startedAt}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

const near = (one: number, other: number) => Math.abs(one - other) <= 0.15 * Math.max(one, other);
/** Von Hand steht oft nur ungefähr, wann ein Lauf war: Das Formular nimmt an, dass er gerade zu Ende ging. */
function isAlike(known: Known, route: Route) {
  if (!near(known.seconds, route.seconds)) return false;
  const later = Date.parse(known.startedAt) - Date.parse(route.startedAt);
  if (known.distance !== null) return near(known.distance, route.meters) && later > -HOUR && later < 36 * HOUR;
  const dayOf = (time: string) => localDay(new Date(time), route.timeZone);
  return later > -HOUR && dayOf(known.startedAt) === dayOf(route.startedAt);
}

/** Ordnet jede Strecke einem Lauf zu, der schon da ist, oder einem neuen. Kein Lauf bekommt zwei, und keine Strecke geht verloren. */
export function planRoutes(person: string, routes: Route[], known: Known[]): Plan[] {
  const open = new Map([...new Map(routes.map((route) => [route.startedAt, route])).values()].map((route) => [route, idOf(person, route.startedAt)]));
  const free = new Set(known);
  const plans: Plan[] = [];
  const give = (route: Route, one: Known) => {
    plans.push({ id: one.id, route, isNew: false });
    open.delete(route);
    free.delete(one);
  };
  /** Zuerst, was sicher zusammengehört, zuletzt, was nur ähnlich ist. */
  const same: ((one: Known, route: Route, id: string) => boolean)[] = [
    (one, _, id) => one.id === id,
    ({ drawn }, { points }) => !!drawn && drawn.join() === points.at(-1)!.join(),
    isAtOnce,
  ];
  for (const test of same) for (const [route, id] of [...open]) {
    const match = [...free].find((one) => test(one, route, id));
    if (match) give(route, match);
  }
  // Was ein Import angelegt hat oder schon eine Strecke hat, ist ein anderer Lauf. Sonst verschwände die zweite Runde am selben Tag.
  const byHand = [...free].filter((one) => !one.drawn && one.id !== idOf(person, new Date(one.startedAt).toISOString()));
  const pairs = [...open.keys()].flatMap((route) => byHand.filter((one) => isAlike(one, route)).map((one) => ({ route, one, apart: Math.abs(Date.parse(one.startedAt) - Date.parse(route.startedAt)) })));
  for (const { route, one } of pairs.sort((a, b) => a.apart - b.apart)) if (open.has(route) && free.has(one)) give(route, one);
  for (const [route, id] of open) plans.push({ id, route, isNew: true });
  return plans;
}
