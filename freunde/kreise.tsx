import { useId } from "react";
import { type GroupMetric, groupMetrics } from "../freigaben/messwerte";
import { Icon } from "../ui/symbole";
import { Avatar } from "./bild";
import styles from "./kreise.module.css";

type Someone = { id: string; username: string; picture: string | null; open?: boolean };

const WIDTH = 320;
const COLORS = ["#1b7d92", "#5856d6", "#b84f14", "#1a7f44"];
/** Je nach Zahl der Kreise: Höhe des Bildes, Mitte, Radius, Abstand der Kreise und der Bilder zur Mitte und die Richtung des ersten Kreises. Die Bilder liegen dort, wo sich nichts überschneidet. */
const shapes = {
  2: { height: 190, middle: 95, radius: 78, away: 45, face: 84, start: 180 },
  3: { height: 190, middle: 104, radius: 66, away: 34, face: 72, start: 270 },
  4: { height: 190, middle: 95, radius: 66, away: 36, face: 77, start: 225 },
};
/** So viele Symbole stehen in jeder Reihe, damit sie in die runde Mitte passen. */
const rows: Record<number, number[]> = { 1: [1], 2: [2], 3: [1, 2], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [2, 3, 2] };

/**
 * Das Zeichen der App für eine Gruppe: ein Kreis je Mitglied, in der Mitte steht, was alle teilen.
 * Wer noch nicht zugesagt hat, ist nur gestrichelt. Alles steht daneben auch als Text, deshalb wird nichts vorgelesen.
 */
export function GroupCircles({ people, metrics }: { people: Someone[]; metrics: GroupMetric[] }) {
  const id = useId();
  const count = Math.min(Math.max(people.length, 2), 4) as 2 | 3 | 4;
  const { height, middle, radius, away, face, start } = shapes[count];
  const at = (index: number, distance: number) => {
    const angle = ((start + (360 / count) * index) * Math.PI) / 180;
    return { x: WIDTH / 2 + Math.cos(angle) * distance, y: middle + Math.sin(angle) * distance };
  };
  const place = ({ x, y }: { x: number; y: number }) => ({ left: `${(x / WIDTH) * 100}%`, top: `${(y / height) * 100}%` });
  const circles = Array.from({ length: count }, (_, index) => ({ ...at(index, away), person: people[index], color: COLORS[index]! }));
  // Jeder Ausschnitt gilt innerhalb des vorigen: Übrig bleibt genau die Fläche, die alle Kreise gemeinsam haben.
  const shared = circles.reduceRight((inner, _, index) => <g clipPath={`url(#${id}${index})`}>{inner}</g>, <rect className={styles.shared} data-alone={people.filter(({ open }) => !open).length < 2 || undefined} width={WIDTH} height={height} />);
  const lines = (rows[metrics.length] ?? []).map((length, row, all) => {
    const before = all.slice(0, row).reduce((sum, one) => sum + one, 0);
    return metrics.slice(before, before + length);
  });

  return (
    <div className={styles.circles} aria-hidden="true">
      <svg viewBox={`0 0 ${WIDTH} ${height}`}>
        <defs>{circles.map(({ x, y }, index) => <clipPath key={index} id={`${id}${index}`}><circle cx={x} cy={y} r={radius} /></clipPath>)}</defs>
        <g className={styles.members}>
          {circles.map(({ x, y, person, color }, index) => person && !person.open && <circle key={index} cx={x} cy={y} r={radius} fill={color} />)}
        </g>
        {shared}
        {circles.map(({ x, y, person }, index) => (!person || person.open) && <circle key={index} className={styles.open} cx={x} cy={y} r={radius - 1} />)}
      </svg>
      {circles.map(({ person, color }, index) => person && <span key={person.id} className={styles.face} data-open={person.open || undefined} style={{ ...place(at(index, face)), "--circle": color } as React.CSSProperties}><Avatar person={person} /></span>)}
      <span className={styles.metrics} style={place({ x: WIDTH / 2, y: middle })}>
        {lines.map((line, row) => (
          <span key={row}>{line.map((metric) => <span key={metric} style={{ color: groupMetrics[metric].color }}><Icon name={groupMetrics[metric].icon} /></span>)}</span>
        ))}
      </span>
    </div>
  );
}
