import type { ReactNode } from "react";
import { Avatar } from "../freunde/bild";
import { FACE, SUMMIT, VIEW, WIDTH, spread, trail } from "./berg";
import { type Challenge, headline, isOver, metricNames, titleOf, timing, total } from "./challenge";
import styles from "./challenges.module.css";

const place = ({ x, y }: { x: number; y: number }) => ({ left: `${((x - VIEW[0]) / VIEW[2]) * 100}%`, top: `${((y - VIEW[1]) / VIEW[3]) * 100}%` });
/** Bis hierhin reichen Hügel und Himmel auf breiten Bildschirmen über die Zeichnung hinaus. */
const FAR = 900;

/** Wer als Wievieltes eingestiegen ist, bestimmt die Farbe des Wegstücks. Sie steht auch in der Liste darunter. */
export const Dot = ({ index }: { index: number }) => <span className={styles.dot} data-part={index} aria-hidden="true" />;

/**
 * Der Berg mit dem Weg zum Gipfel. Beim Rennen steht jedes Gesicht so weit oben, wie die eigene Summe reicht, zusammen liegen alle Stücke hintereinander.
 * Alles davon steht auch als Text da, deshalb wird die Zeichnung nicht vorgelesen.
 */
function Mountain({ challenge: { kind, goal, joined, people } }: { challenge: Challenge }) {
  const together = kind === "together";
  const sum = total(people);
  // Über das Ziel hinaus gibt es keinen Weg mehr, dann teilen sich alle den ganzen.
  const whole = Math.max(goal, sum);
  const faces = joined && !together ? spread(people.map((one) => ({ ...one, share: (one.value ?? 0) / goal }))) : [];
  const [tip] = joined && together ? spread([{ me: true, share: sum / goal }]) : [];
  return (
    <div className={styles.stage} aria-hidden="true">
      <svg viewBox={VIEW.join(" ")}>
        <circle className={styles.glow} cx="84" cy="196" r="96" />
        <circle className={styles.sun} cx="84" cy="196" r="17" />
        <path className={styles.back} d={`M${-FAR} 330V250C-500 200 -300 262 -60 214L0 236 44 206 82 226 132 170 172 206 226 134 262 170 312 120 361 168 420 150 520 220 ${FAR} 230V330Z`} />
        <path className={styles.front} d={`M${-FAR} 330V300C-500 270 -240 312 0 290L${trail.slice(1)}L302 92C322 116 336 150 361 176C400 214 460 250 ${FAR} 280V330Z`} />
        <path className={styles.way} d={trail} />
        {joined && together && people.map(({ id, value }, index) => {
          const from = people.slice(0, index).reduce((before, one) => before + (one.value ?? 0), 0);
          return value ? <path key={id} className={styles.part} data-part={index} d={trail} pathLength={1000} style={{ strokeDasharray: `${Math.max(2, (value / whole) * 1000 - 5)} 2000`, strokeDashoffset: (-from / whole) * 1000 }} /> : null;
        })}
        <g className={styles.flag} transform={`translate(${SUMMIT.x + 4} ${SUMMIT.y})`}><path d="M0 2V-32" /><path d="M1-31C9-36 15-26 25-31V-16C15-11 9-21 1-16Z" /></g>
        {faces.map(({ id, foot, face }) => <g key={id} className={styles.foot}><path d={`M${foot.x} ${foot.y}L${face.x} ${face.y}`} /><circle cx={foot.x} cy={foot.y} r="3.5" /></g>)}
      </svg>
      {faces.map(({ face, ...person }) => <span key={person.id} className={styles.face} data-me={person.me || undefined} style={{ ...place(face), width: `${(FACE[person.me ? "me" : "other"] / WIDTH) * 100}%` }}><Avatar person={person} /></span>)}
      {tip && <span className={styles.percent} style={place(tip.face)}>{Math.floor((sum / goal) * 100)} %</span>}
    </div>
  );
}

/** Das große Bild. Mit `title` ist es eine Karte, die auch sagt, um welche Challenge es geht. */
export function Hero({ challenge, today, title, children }: { challenge: Challenge; today: string; title?: boolean; children?: ReactNode }) {
  const { above, big, below } = headline(challenge, today);
  return (
    <div className={styles.hero} data-over={isOver(challenge, today) || undefined}>
      <div className={styles.text}>
        {title && <span className={styles.name}>{titleOf(challenge)}<small>{challenge.group_name} · {metricNames[challenge.metric]} · {timing(challenge, today)}</small></span>}
        <p><span>{above}</span> <strong>{big}</strong> <span>{below}</span></p>
        {children}
      </div>
      <Mountain challenge={challenge} />
    </div>
  );
}
