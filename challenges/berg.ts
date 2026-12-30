/** Der Weg auf den Berg, als Zeichnung und zum Ausrechnen, wo jemand steht. */
export const WIDTH = 361;
/** Ausschnitt der Zeichnung: links, oben, Breite, Höhe. */
export const VIEW = [0, 50, WIDTH, 280] as const;

type Point = { x: number; y: number };
const way: Point[] = [[14, 286], [58, 272], [92, 246], [128, 238], [164, 206], [200, 192], [232, 152], [262, 134], [290, 92]].map(([x, y]) => ({ x: x!, y: y! }));
export const SUMMIT = way.at(-1)!;

/** Von Punkt zu Punkt ein weicher Bogen, der waagerecht beginnt und endet. */
export const trail = way.map(({ x, y }, index) => {
  if (index === 0) return `M${x} ${y}`;
  const before = way[index - 1]!;
  const middle = (before.x + x) / 2;
  return `C${middle} ${before.y} ${middle} ${y} ${x} ${y}`;
}).join(" ");

const STEPS = 24;
/** Derselbe Weg in kurzen Stücken, mit der Länge bis dorthin. */
const samples = way.slice(1).flatMap((to, index) => {
  const from = way[index]!;
  const middle = (from.x + to.x) / 2;
  return Array.from({ length: STEPS }, (_, step) => {
    const t = (step + 1) / STEPS, s = 1 - t;
    const [a, b, c, d] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    return { x: a * from.x + (b + c) * middle + d * to.x, y: (a + b) * from.y + (c + d) * to.y };
  });
}).reduce<(Point & { length: number })[]>((list, point) => {
  const last = list.at(-1)!;
  return [...list, { ...point, length: last.length + Math.hypot(point.x - last.x, point.y - last.y) }];
}, [{ ...way[0]!, length: 0 }]);

/** Die Stelle nach diesem Anteil des Weges, 0 ist unten und 1 der Gipfel. */
export function pointAt(share: number): Point {
  const wanted = Math.min(1, Math.max(0, share)) * samples.at(-1)!.length;
  const index = Math.max(1, samples.findIndex(({ length }) => length >= wanted));
  const [a, b] = [samples[index - 1]!, samples[index]!];
  const part = (wanted - a.length) / (b.length - a.length);
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

/** Durchmesser der Gesichter in der Zeichnung. */
export const FACE = { me: 40, other: 32 };
/** So weit neben dem Weg steht jemand, so nah wie möglich, ohne dass sich etwas überdeckt. Minus ist darüber. */
const sides = [-22, 27, ...Array.from({ length: 26 }, (_, index) => 30 + index * 4).flatMap((far) => [-far, far])];

/** Verteilt die Gesichter. Man selbst steht immer direkt am Weg, alle anderen weichen aus. `foot` ist die genaue Stelle. */
export function spread<Someone extends { me: boolean; share: number }>(people: Someone[]): (Someone & { foot: Point; face: Point })[] {
  const placed: { me: boolean; face: Point }[] = [];
  const found = new Map<Someone, { foot: Point; face: Point }>();
  for (const one of [...people].sort((a, b) => Number(b.me) - Number(a.me) || b.share - a.share)) {
    const foot = pointAt(one.share);
    const x = Math.min(WIDTH - 30, Math.max(30, foot.x));
    const room = (other: { me: boolean }) => (FACE[one.me ? "me" : "other"] + FACE[other.me ? "me" : "other"]) / 2 + 2;
    const free = sides.map((side) => ({ x, y: foot.y + side })).filter(({ y }) => y < VIEW[1] + VIEW[3] - 16);
    const face = free.find((spot) => placed.every((other) => Math.hypot(spot.x - other.face.x, spot.y - other.face.y) >= room(other))) ?? free[0]!;
    placed.push({ me: one.me, face });
    found.set(one, { foot, face });
  }
  return people.map((one) => ({ ...one, ...found.get(one)! }));
}
