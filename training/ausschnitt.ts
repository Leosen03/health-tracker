import { GROUND, HEIGHT, shapes } from "./koerper";
import type { Load } from "./muskeln";

/** Welcher Teil der Figur auf einem kleinen Bild zu sehen ist. */
export type Part = "upper" | "lower" | "whole";

/** Hier endet der Bauch und beginnen die Beine. */
const HIPS = 4;

/**
 * Dort, wo die Muskeln glühen. Sind Oberkörper und Beine ähnlich gefordert, ist die ganze Figur zu sehen.
 * Zum Quadrat, damit viele schwach geforderte Muskeln nicht mehr zählen als wenige starke.
 */
export function partFor(load: Load): Part {
  let [upper, lower] = [0, 0];
  for (const [muscle, heat = 0] of Object.entries(load)) {
    const { from, to } = shapes.find((shape) => shape.muscle === muscle)!;
    if ((from[1] + to[1]) / 2 > HIPS) upper += heat ** 2;
    else lower += heat ** 2;
  }
  if (Math.min(upper, lower) * 2 >= Math.max(upper, lower)) return "whole";
  return upper > lower ? "upper" : "lower";
}

/** So breit ist der Ausschnitt in Kopfhöhen. Beide Figuren passen gerade hinein. */
const WIDE = 7.6;
/** Etwas Luft über dem Kopf. */
const AIR = 0.15;

/** Für ein Bild von `width` × `height`: Höhe der ganzen Figur und was davon oben wegfällt, in denselben Punkten. */
export function cropOf(part: Part, width: number, height: number) {
  if (part === "whole") return { full: height, top: 0 };
  const full = Math.round((HEIGHT * width) / WIDE);
  return { full, top: part === "upper" ? Math.round((AIR * width) / WIDE) : full - height };
}

/** Derselbe Ausschnitt für die einfache Figur. */
export function boxOf(part: Part, width: number, height: number) {
  const { full, top } = cropOf(part, width, height);
  const unit = HEIGHT / full;
  return [-width / 2 * unit, GROUND - HEIGHT + top * unit, width * unit, height * unit].map((value) => Number(value.toFixed(3))).join(" ");
}
