"use client";

import { useId, useState } from "react";
import type { Workout } from "./eingabe";
import { RUN } from "./programme";
import { type Pulse, type Zone, averageOf, piecesOf, zonesOf } from "./puls";
import styles from "./puls.module.css";
import { WeekSlider } from "./wochenwahl";
import { type Fact, Facts, Said, clock, count, dayText, kilometres, pace, spoken } from "./zahlen";

const [WIDTH, TOP, FLOOR] = [290, 12, 150];
/** So fein lässt sich durch das Training ziehen, auch mit den Pfeiltasten. */
const STEPS = 100;
const names: Record<Zone, string> = { high: "Hoch", middle: "Mittel", low: "Ruhig" };
const perMinute = (beats: number) => `${beats} Schläge pro Minute`;

/** Die Pulskurve, über die man zieht. `whole` heißt: Sie steht allein und nennt auch Tag, Dauer und Kalorien. */
export function PulseView({ workout, pulse: { highest, points, kcal }, top, whole }: { workout: Workout; pulse: Pulse & { kcal: number | null }; /** Der höchste Puls der letzten 90 Tage. */ top: number; whole: boolean }) {
  const id = useId();
  // Beginnt beim höchsten Punkt, denn der interessiert am meisten.
  const peak = points.reduce((best, point) => (point[1] > best[1] ? point : best));
  const length = Math.max(workout.seconds, points.at(-1)![0] + 1);
  const [step, setStep] = useState<number>();
  const at = step === undefined ? peak[0] : ((step + 0.5) / STEPS) * length;
  const [second, beats] = points.reduce((best, point) => (Math.abs(point[0] - at) < Math.abs(best[0] - at) ? point : best));
  const index = step ?? Math.min(Math.floor((peak[0] / length) * STEPS), STEPS - 1);

  const [low, high] = [Math.floor(Math.min(...points.map(([, value]) => value)) / 20) * 20, Math.ceil(peak[1] / 20) * 20];
  const x = (time: number) => Math.round((time / length) * WIDTH * 10) / 10;
  const y = (value: number) => Math.round((FLOOR - ((value - low) / Math.max(high - low, 20)) * (FLOOR - TOP)) * 10) / 10;
  const pieces = piecesOf(points).map((piece) => `M${piece.map(([time, value]) => `${x(time)} ${y(value)}`).join("L")}${piece.length === 1 ? "h0.1" : ""}`);
  const lines = Array.from({ length: Math.round((high - low) / 20) + 1 }, (_, row) => low + row * 20).filter((_, row, all) => all.length < 6 || row % 2 === 0);
  const minute = Math.floor(second / 60) + 1;
  const spread = zonesOf(points, Math.max(top, highest));
  const longest = spread.reduce((sum, { seconds }) => sum + seconds, 0);
  const facts: Fact[] = [
    { label: "Schnitt", value: String(averageOf(points)), said: perMinute(averageOf(points)) },
    { label: "Höchster", value: String(highest), said: perMinute(highest) },
    ...(whole && workout.distance !== undefined ? [{ label: "km", value: kilometres(workout.distance) }, { label: "pro km", value: pace(workout.distance, workout.seconds), said: spoken(Math.round(workout.seconds / (workout.distance / 1000))) }] : []),
    ...(whole ? [{ label: "Dauer", value: clock(workout.seconds), said: spoken(workout.seconds) }] : []),
    ...(whole && workout.kcal !== null ? [{ label: "kcal", value: workout.kcal.toLocaleString("de-DE") }] : []),
  ];

  return (
    <>
      <section className={styles.stage} aria-labelledby={id}>
        <div className={styles.head}>
          <h2 id={id}>Puls</h2>
          <span>{whole && step === undefined ? dayText(workout, "short") : `Minute ${minute}`}</span>
        </div>
        <p className={styles.value}><strong>{beats}</strong> Schläge/min</p>
        <div className={styles.plot}>
          <WeekSlider label="Zeitpunkt im Training" free count={STEPS} index={index} text={`Minute ${minute}: ${perMinute(beats)}`} onChoose={setStep}>
            <svg className={styles.curve} viewBox={`0 0 ${WIDTH} ${FLOOR + 6}`} aria-hidden="true">
              <defs>
                <linearGradient id={`${id}-heat`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(Math.max(top, highest) * 0.9)} y2={y(Math.max(top, highest) * 0.55)}>
                  <stop stopColor="#ff4d6d" /><stop offset="0.5" stopColor="#c66bff" /><stop offset="1" stopColor="#5aa8ff" />
                </linearGradient>
              </defs>
              {lines.map((value) => <g key={value}><line x1="0" x2={WIDTH} y1={y(value)} y2={y(value)} /><text x={WIDTH + 34} y={y(value) + 4} textAnchor="end">{value}</text></g>)}
              <g className={styles.glow} stroke={`url(#${id}-heat)`}>{pieces.map((d) => <path key={d} d={d} />)}</g>
              <g className={styles.line} stroke={`url(#${id}-heat)`}>{pieces.map((d) => <path key={d} d={d} />)}</g>
              <line className={styles.now} x1={x(second)} x2={x(second)} y1={TOP - 8} y2={FLOOR} />
              <circle cx={x(second)} cy={y(beats)} r="6" />
            </svg>
          </WeekSlider>
          <div className={styles.axis} aria-hidden="true"><span>Start</span><span>{Math.max(Math.round(length / 60), 1)} Min.</span></div>
        </div>
        <Facts facts={facts} />
      </section>
      <p className={styles.foot}>Zieh über die Kurve, um jeden Moment zu sehen. {kcal !== null ? " Die Kalorien sind gemessen, dein Ruheumsatz ist dabei." : whole && workout.kcal !== null && " Kalorien geschätzt."}{whole && workout.program === RUN && " Falsch eingetragen? Lösch den Lauf und trag ihn neu ein."}</p>
      <section className={styles.zones} aria-labelledby={`${id}-zones`}>
        <h2 id={`${id}-zones`}>Wie hoch dein Puls war</h2>
        <ul role="list">
          {spread.map(({ zone, from, seconds }, row) => (
            <li key={zone} data-zone={zone}>
              <span>{names[zone]}<small>{row < 2 ? `ab ${from}` : `unter ${spread[1]!.from}`}</small></span>
              <i aria-hidden="true"><b style={{ width: `${(seconds / longest) * 100}%` }} /></i>
              <span><Said said={count(Math.round(seconds / 60), "Minute", "Minuten")}>{`${Math.round(seconds / 60)} Min.`}</Said></span>
            </li>
          ))}
        </ul>
        <p>{top ? `Verglichen mit deinem höchsten Puls in den 90 Tagen bis zu diesem Training: ${Math.max(top, highest)}.` : `Verglichen mit dem höchsten Puls dieses Trainings: ${highest}.`}</p>
      </section>
    </>
  );
}
