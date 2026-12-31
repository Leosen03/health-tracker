import { type CSSProperties, useId } from "react";
import { exerciseLoad } from "./last";
import { MusclePicture } from "./muskelbild";
import { type Plate, platesOf } from "./rekorde";
import styles from "./rekorde.module.css";
import { exerciseOf } from "./uebungen";

/** Farbe wie bei Wettkampfscheiben, dazu Höhe und Dicke im Bild. */
const looks: Record<Plate, [color: string, height: number, thick: number]> = {
  25: ["#e5484d", 92, 13], 20: ["#3b82f6", 92, 13], 15: ["#f5b301", 82, 13], 10: ["#2fa36b", 70, 10], 5: ["#f4f4f7", 54, 7], 2.5: ["#d94a56", 42, 7], 1.25: ["#b9bcc6", 34, 7],
};
const SLEEVE = 52;

/** Zwei Verläufe: Stahl für die Stange, Licht und Schatten für alles Farbige. */
const Metal = ({ id }: { id: string }) => (
  <defs>
    <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#f3f4f8" /><stop offset=".5" stopColor="#aeb2bf" /><stop offset="1" stopColor="#6d7180" /></linearGradient>
    <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff" stopOpacity=".38" /><stop offset=".3" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".42" /></linearGradient>
  </defs>
);
const Block = ({ id, x, y, width, height, color, round = 3.5 }: { id: string; x: number; y: number; width: number; height: number; color: string; round?: number }) => (
  <>{[color, `url(#${id}l)`].map((fill) => <rect key={fill} x={x} y={y} width={width} height={height} rx={round} fill={fill} />)}</>
);

function Barbell({ weight, wide }: { weight: number; wide: boolean }) {
  const id = useId();
  const width = wide ? 340 : 220;
  const plates = platesOf(weight);
  // Sehr viele Scheiben rücken zusammen, damit sie auf die Stange passen.
  const fit = Math.min(1, SLEEVE / plates.reduce((sum, plate) => sum + looks[plate][2], 0));
  const steel = `url(#${id}s)`;
  return (
    <svg viewBox={`0 0 ${width} 104`}>
      <Metal id={id} />
      <rect x="70" y="49" width={width - 140} height="6" fill={steel} />
      {[14, width - 72].map((x) => <rect key={x} x={x} y="47" width="58" height="10" rx="3" fill={steel} />)}
      {[70, width - 76].map((x) => <rect key={x} x={x} y="43" width="6" height="18" rx="2" fill={steel} />)}
      {plates.map((plate, index) => {
        const [color, height, thick] = looks[plate];
        const x = 69 - plates.slice(0, index + 1).reduce((sum, one) => sum + looks[one][2] * fit, 0);
        return ["left", "right"].map((side) => (
          <g key={`${index}${side}`} className={styles.plate} data-side={side} style={{ "--at": index } as CSSProperties}>
            <Block id={id} x={side === "left" ? x : width - x - thick * fit} y={52 - height / 2} width={thick * fit - 1} height={height} color={color} />
          </g>
        ));
      })}
    </svg>
  );
}

/** Je schwerer, desto größer die Köpfe. */
function Dumbbell({ weight }: { weight: number }) {
  const id = useId();
  const height = 40 + (Math.min(weight, 50) / 50) * 44, width = 20 + (Math.min(weight, 50) / 50) * 14;
  return (
    <svg viewBox="0 0 220 104">
      <Metal id={id} />
      <rect x="76" y="46" width="68" height="12" rx="5" fill={`url(#${id}s)`} />
      {[[82 - width, 82 - width * 1.55], [138, 138 + width]].map(([inner, outer]) => (
        <g key={inner}>
          <Block id={id} x={outer!} y={52 - height * 0.4} width={width * 0.55} height={height * 0.8} color="#3f4154" round={5} />
          <Block id={id} x={inner!} y={52 - height / 2} width={width} height={height} color="#565970" round={6} />
        </g>
      ))}
    </svg>
  );
}

/** Der Gewichtsblock einer Maschine: Je zwanzig Kilo hebt eine Platte mit. */
function Stack({ weight }: { weight: number }) {
  const id = useId();
  const lifted = Math.min(Math.max(Math.round(weight / 20), 1), 10);
  return (
    <svg viewBox="0 0 220 104">
      <Metal id={id} />
      {[72, 144].map((x) => <rect key={x} x={x} y="2" width="4" height="100" fill={`url(#${id}s)`} opacity=".55" />)}
      <rect x="108.5" y="0" width="3" height="14" fill={`url(#${id}s)`} />
      {Array.from({ length: 10 }, (_, index) => <Block key={index} id={id} x={64} y={index < lifted ? 12 + index * 7.8 : 22 + index * 7.8} width={92} height={6.6} color={index < lifted ? "#ff8a3d" : "#3f4154"} round={2} />)}
    </svg>
  );
}

function Kettlebell() {
  const id = useId();
  return (
    <svg viewBox="0 0 220 104">
      <Metal id={id} />
      <path d="M93 50c-10-22-6-38 17-38s27 16 17 38" fill="none" stroke={`url(#${id}s)`} strokeWidth="9" strokeLinecap="round" />
      {["#565970", `url(#${id}l)`].map((fill) => <circle key={fill} cx="110" cy="68" r="31" fill={fill} />)}
    </svg>
  );
}

/** Womit der beste Satz gelang. Das Gewicht steht immer als Text daneben, deshalb wird das Bild nicht vorgelesen. Ohne Gerät glühen die Muskeln. */
export function Gear({ exercise, weight, wide = false }: { exercise: string; weight?: number; wide?: boolean }) {
  const known = exerciseOf(exercise);
  if (!known) return null;
  const { equipment } = known;
  return (
    <span className={styles.gear} data-wide={wide || undefined} aria-hidden="true">
      {!weight || known.timed ? <MusclePicture load={exerciseLoad(known)} />
        : equipment === "barbell" ? <Barbell weight={weight} wide={wide} />
        : equipment === "dumbbell" ? <Dumbbell weight={weight} />
        : equipment === "kettlebell" ? <Kettlebell />
        : <Stack weight={weight} />}
    </span>
  );
}
