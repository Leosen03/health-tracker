import type { RoutePoint } from "../import/strecken";

/** Stücke gleicher Farbe, von langsam (0) bis schnell (`STEPS` − 1). */
export const STEPS = 25;
export type Line = { width: number; height: number; start: [x: number, y: number]; whole: string; parts: { step: number; d: string }[] };

/** Tempo wird über so viele Punkte je Seite gemittelt, sonst flackert die Farbe. */
const AROUND = 4;
/** Wer fast gleichmäßig läuft, bekommt eine Farbe. Ohne diese Grenze sähen Messfehler wie Sprints aus. */
const EVEN = 0.08;

/** Setzt die Strecke in ein Feld, Norden oben, und färbt sie nach dem Tempo auf genau diesem Lauf. */
export function lineOf(points: RoutePoint[], width: number, height: number, margin: number): Line {
  const [xs, ys] = [points.map(([east]) => east), points.map(([, north]) => -north)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((width - 2 * margin) / Math.max(right - left, 1), (height - 2 * margin) / Math.max(bottom - top, 1));
  const place = (value: number, low: number, high: number, size: number) => Math.round((size / 2 + (value - (low + high) / 2) * scale) * 10) / 10;
  const spots = points.map((_, index): [number, number] => [place(xs[index]!, left, right, width), place(ys[index]!, top, bottom, height)]);

  const speeds = points.slice(1).map((_, index) => {
    const [from, to] = [points[Math.max(index - AROUND, 0)]!, points[Math.min(index + 1 + AROUND, points.length - 1)]!];
    return (to[2] - from[2]) / Math.max(to[3] - from[3], 1);
  });
  const sorted = speeds.toSorted((a, b) => a - b);
  const [slow, middle, fast] = [0.05, 0.5, 0.95].map((share) => sorted[Math.round(share * (sorted.length - 1))]!) as [number, number, number];
  const spread = Math.max(fast - slow, middle * EVEN);
  const low = (fast + slow - spread) / 2;
  const steps = speeds.map((speed) => Math.min(Math.max(Math.floor(((speed - low) / spread) * STEPS), 0), STEPS - 1));

  const parts: Line["parts"] = [];
  steps.forEach((step, index) => {
    const to = `L${spots[index + 1]!.join(" ")}`;
    if (parts.at(-1)?.step === step) parts.at(-1)!.d += to;
    else parts.push({ step, d: `M${spots[index]!.join(" ")}${to}` });
  });
  return { width, height, start: spots[0]!, whole: `M${spots.map((spot) => spot.join(" ")).join("L")}`, parts };
}
