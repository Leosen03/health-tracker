/** Der Puls während eines Trainings. Reine Rechnung, läuft im Browser beim Import und auf dem Server beim Empfang. */

/** Sekunden ab dem Start, auch in Pausen gezählt, und Schläge pro Minute. */
export type PulsePoint = [second: number, beats: number];
export type Pulse = { /** Die höchste einzelne Messung. */ highest: number; points: PulsePoint[] };

export const LEAST_PULSE = 10, MOST_PULSE = 300;
export const BEATS = { least: 20, most: 300 };
/** So viele Sekunden dürfen im Schnitt zwischen zwei Messungen liegen. Läuft auf der Uhr kein Training, misst sie nur alle paar Minuten. */
const SPARSE = 30;
/** Dichter misst die Uhr nicht. */
const DENSE = 5;

/** In so vielen Minuten muss gemessen worden sein. Sonst lag das Training woanders, etwa bei einem Lauf, der erst später eingetragen wurde. */
const COVERED = 0.9;

/**
 * `null`, wenn die Uhr in dieser Zeit kein Training aufgezeichnet hat. `from` und `start` in Millisekunden.
 * `exact` heißt: Die Zeit kommt aus der Aufzeichnung selbst. Dann dürfen Pausen Lücken lassen.
 */
export function pulseOf(samples: { start: number; value: number }[], from: number, seconds: number, exact = false): Pulse | null {
  const inside = samples.filter(({ start }) => start >= from && start < from + seconds * 1000);
  if (seconds / inside.length > SPARSE) return null;
  const minutes = new Set(inside.map(({ start }) => Math.floor((start - from) / 60_000)));
  if (!exact && minutes.size < COVERED * Math.ceil(seconds / 60)) return null;
  const width = Math.max(DENSE, Math.ceil(seconds / MOST_PULSE));
  const groups = Map.groupBy(inside, ({ start }) => Math.floor((start - from) / 1000 / width));
  if (groups.size < LEAST_PULSE) return null;
  const highest = Math.max(...inside.map(({ value }) => value));
  // Der höchste Wert bleibt stehen, sonst wäre er in der Kurve nicht zu finden.
  const mean = (group: typeof inside) => Math.round(group.some(({ value }) => value === highest) ? highest : group.reduce((sum, { value }) => sum + value, 0) / group.length);
  return {
    highest: Math.round(highest),
    points: [...groups].sort(([a], [b]) => a - b).map(([index, group]) => [index * width, mean(group)]),
  };
}

/** So viel vom Training muss die Uhr abdecken, sonst wäre die Summe zu klein. */
const ENOUGH = 0.95;

/** Gemessene aktive Kalorien der Uhr in dieser Zeit, ohne Ruheumsatz. Was über Anfang oder Ende ragt, zählt anteilig. `null`, wenn zu viel fehlt. */
export function kcalOf(samples: { start: number; end: number; value: number; watch: boolean }[], from: number, seconds: number): number | null {
  const to = from + seconds * 1000;
  let [sum, covered, last] = [0, 0, from];
  for (const { start, end, value, watch } of samples.toSorted((a, b) => a.start - b.start)) {
    // Was sich überschneidet, zählt einmal.
    const [first, until] = [Math.max(start, last), Math.min(end, to)];
    if (!watch || until <= first) continue;
    sum += (value * (until - first)) / (end - start);
    covered += until - first;
    last = until;
  }
  const kcal = Math.round(sum);
  return covered >= ENOUGH * seconds * 1000 && kcal >= 1 && kcal <= 5000 ? kcal : null;
}

/** Üblicher Abstand zweier Punkte in Sekunden. */
const stepOf = (points: PulsePoint[]) => points.slice(1).map(([second], index) => second - points[index]![0]).sort((a, b) => a - b)[Math.floor((points.length - 1) / 2)]!;
/** Ab diesem Abstand in Sekunden fehlt etwas. */
const gapOf = (points: PulsePoint[]) => Math.max(60, stepOf(points) * 3);

/** Wie lange jeder Punkt gilt: bis zum nächsten. Vor einer Lücke und am Ende nur so lange wie üblich. */
function lengthsOf(points: PulsePoint[]) {
  const [step, gap] = [stepOf(points), gapOf(points)];
  return points.map(([second], index) => {
    const next = points[index + 1]?.[0];
    return next !== undefined && next - second <= gap ? next - second : step;
  });
}

export function averageOf(points: PulsePoint[]) {
  const lengths = lengthsOf(points);
  return Math.round(points.reduce((sum, [, beats], index) => sum + beats * lengths[index]!, 0) / lengths.reduce((sum, length) => sum + length, 0));
}

/** Ab diesem Anteil am höchsten Puls gilt er als mittel oder hoch. Das ist eine Einteilung zum Vergleichen, keine Empfehlung. */
const [MIDDLE, HIGH] = [0.65, 0.8];
export const zones = ["high", "middle", "low"] as const;
export type Zone = (typeof zones)[number];
export function zonesOf(points: PulsePoint[], top: number) {
  const from: Record<Zone, number> = { high: Math.round(HIGH * top), middle: Math.round(MIDDLE * top), low: 0 };
  const lengths = lengthsOf(points);
  const seconds: Record<Zone, number> = { high: 0, middle: 0, low: 0 };
  for (const [index, [, beats]] of points.entries()) seconds[zones.find((zone) => beats >= from[zone])!] += lengths[index]!;
  return zones.map((zone) => ({ zone, from: from[zone], seconds: seconds[zone] }));
}

/** Zusammenhängende Stücke. Wo die Uhr länger nichts gemessen hat, bleibt eine Lücke statt einer erfundenen Linie. */
export function piecesOf(points: PulsePoint[]): PulsePoint[][] {
  const gap = gapOf(points);
  const pieces: PulsePoint[][] = [];
  for (const point of points) {
    const before = pieces.at(-1)?.at(-1);
    if (before && point[0] - before[0] <= gap) pieces.at(-1)!.push(point);
    else pieces.push([point]);
  }
  return pieces;
}

const isWhole = (value: unknown, low: number, high: number) => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;
/** Prüft, was der Browser beim Import schickt. */
export function isPulse(input: unknown): input is Pulse {
  const { highest, points } = (typeof input === "object" && input !== null ? input : {}) as Partial<Pulse>;
  if (!isWhole(highest, BEATS.least, BEATS.most) || !Array.isArray(points) || points.length < LEAST_PULSE || points.length > MOST_PULSE) return false;
  return points.every((point: unknown, index) => Array.isArray(point) && point.length === 2 && isWhole(point[0], index ? points[index - 1]![0] + 1 : 0, 86_400) && isWhole(point[1], BEATS.least, highest!));
}
