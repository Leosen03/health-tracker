"use client";

import { type PointerEvent, useId, useRef, useState } from "react";
import { type DialHour, hourAt, scaleOf } from "./tag-rechnen";
import styles from "./tag.module.css";

type Whole = Omit<DialHour, "hour">;
const MIDDLE = 170;
/** Der Puls liegt außen, die Bewegung innen. Dazwischen stehen die Uhrzeiten. */
const PULSE = [118, 162] as const;
const MOVE = [68, 98] as const;
const round = (value: number) => Math.round(value * 100) / 100;
const spot = (hour: number, radius: number) => {
  const angle = (hour / 24) * 2 * Math.PI;
  return `${round(MIDDLE + Math.sin(angle) * radius)} ${round(MIDDLE - Math.cos(angle) * radius)}`;
};
const ray = (hour: number, from: number, to: number) => `M${spot(hour + 0.5, from)}L${spot(hour + 0.5, Math.max(to, from + 0.1))}`;
const whole = (value: number) => Math.round(value).toLocaleString("de-DE");
const distance = (km: number) => km.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 24 Stunden als Ring, Mitternacht oben. Für Tastatur und VoiceOver ist er ein Schieberegler, 0 heißt: der ganze Tag. */
export function DayDial({ hours, day }: { hours: DialHour[]; day: Whole }) {
  const id = useId();
  const [chosen, setChosen] = useState<number | null>(null);
  const dragging = useRef(false);
  const measured = hours.some(({ pulse, kcal, km }) => pulse || kcal !== null || km !== null);
  const now: Whole = chosen === null ? day : hours[chosen]!;
  const title = chosen === null ? "Ganzer Tag" : `${chosen} bis ${chosen + 1} Uhr`;

  const [low, high] = hours.some(({ pulse }) => pulse) ? scaleOf(hours) : [40, 100];
  const out = (beats: number) => PULSE[0] + ((beats - low) / (high - low)) * (PULSE[1] - PULSE[0]);
  const most = Math.max(...hours.map(({ kcal }) => kcal ?? 0), 1);
  const beats = hours.flatMap(({ hour, pulse }) => (pulse ? { hour, d: ray(hour, out(pulse.low), out(pulse.high)) } : []));
  // Schwach darunter bis zum tiefsten Schlag, damit man die Höhe auf einen Blick vergleicht.
  const feet = hours.flatMap(({ hour, pulse }) => (pulse ? { hour, d: ray(hour, PULSE[0], out(pulse.low)) } : []));
  const moves = hours.flatMap(({ hour, kcal }) => (kcal === null ? [] : { hour, d: ray(hour, MOVE[0], MOVE[0] + (kcal / most) * (MOVE[1] - MOVE[0])) }));

  const slide = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setChosen(hourAt(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2));
  };
  const said = [
    now.pulse && `Puls ${now.pulse.average === null ? "" : `im Schnitt ${whole(now.pulse.average)}, `}von ${whole(now.pulse.low)} bis ${whole(now.pulse.high)}`,
    now.kcal !== null && `${whole(now.kcal)} Kilokalorien`,
    now.km !== null && `${distance(now.km)} Kilometer`,
  ].filter(Boolean).join(", ") || "kein Wert";
  const range = now.pulse?.average === null;
  const facts = [
    ["Tiefster", now.pulse && whole(now.pulse.low)], ["Höchster", now.pulse && whole(now.pulse.high)],
    ["kcal aktiv", now.kcal !== null && whole(now.kcal)], ["km", now.km !== null && distance(now.km)],
  ] as const;

  return (
    <>
      <div className={styles.dial}>
        {/* Eine eigene Zeichnung, denn Safari zeichnet weiche Kanten nur an der ganzen, nicht an einem Teil davon. */}
        <svg className={styles.glow} viewBox="0 0 340 340" aria-hidden="true">
          {([["heat", beats, 14], ["move", moves, 10]] as const).map(([name, rays, width]) => (
            <g key={name} stroke={`url(#${id}-${name})`} strokeWidth={width}>{rays.map(({ hour, d }) => <path key={hour} d={d} data-off={chosen !== null && chosen !== hour || undefined} />)}</g>
          ))}
        </svg>
        <svg viewBox="0 0 340 340" aria-hidden="true">
          <defs>
            <radialGradient id={`${id}-heat`} gradientUnits="userSpaceOnUse" cx={MIDDLE} cy={MIDDLE} r={PULSE[1]}>
              <stop offset={PULSE[0] / PULSE[1]} stopColor="#5aa8ff" /><stop offset="0.84" stopColor="#c66bff" /><stop offset="1" stopColor="#ff4d6d" />
            </radialGradient>
            <radialGradient id={`${id}-move`} gradientUnits="userSpaceOnUse" cx={MIDDLE} cy={MIDDLE} r={MOVE[1]}>
              <stop offset={MOVE[0] / MOVE[1]} stopColor="#ff9f43" /><stop offset="1" stopColor="#ffd75e" />
            </radialGradient>
          </defs>
          <circle className={styles.track} cx={MIDDLE} cy={MIDDLE} r={(PULSE[0] + PULSE[1]) / 2} strokeWidth={PULSE[1] - PULSE[0] + 14} />
          <circle className={styles.track} cx={MIDDLE} cy={MIDDLE} r={(MOVE[0] + MOVE[1]) / 2} strokeWidth={MOVE[1] - MOVE[0] + 8} />
          {chosen !== null && <path className={styles.wedge} d={`M${spot(chosen, MOVE[0] - 4)}L${spot(chosen, PULSE[1] + 7)}A${PULSE[1] + 7} ${PULSE[1] + 7} 0 0 1 ${spot(chosen + 1, PULSE[1] + 7)}L${spot(chosen + 1, MOVE[0] - 4)}A${MOVE[0] - 4} ${MOVE[0] - 4} 0 0 0 ${spot(chosen, MOVE[0] - 4)}Z`} />}
          {([["heat", beats, 14], ["move", moves, 10]] as const).map(([name, rays, width]) => (
            <g key={name} stroke={`url(#${id}-${name})`} strokeWidth={width}>
              {name === "heat" && <g className={styles.feet}>{feet.map(({ hour, d }) => <path key={hour} d={d} data-off={chosen !== null && chosen !== hour || undefined} />)}</g>}
              <g className={styles.rays}>{rays.map(({ hour, d }) => <path key={hour} d={d} pathLength="1" style={{ "--hour": hour } as React.CSSProperties} data-off={chosen !== null && chosen !== hour || undefined} />)}</g>
            </g>
          ))}
          {[0, 6, 12, 18].map((hour) => {
            const [x, y] = spot(hour, 108).split(" ");
            return <text key={hour} x={x} y={Number(y) + 4}>{hour}</text>;
          })}
          <text className={styles.when} x={MIDDLE} y="136">{title}</text>
          <text className={styles.big} data-range={range || undefined} x={MIDDLE} y="187">{!now.pulse ? "–" : range ? `${whole(now.pulse.low)}–${whole(now.pulse.high)}` : whole(now.pulse.average!)}</text>
          <text className={styles.when} x={MIDDLE} y="208">{range ? "Puls" : "Puls im Schnitt"}</text>
        </svg>
        {measured && (
          <>
            <div className={styles.touch}
              onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); dragging.current = true; slide(event); }}
              onPointerMove={(event) => { if (dragging.current) slide(event); }}
              onPointerUp={() => { dragging.current = false; }}
              onPointerCancel={() => { dragging.current = false; }} />
            <input type="range" aria-label="Stunde" min={0} max={24} value={chosen === null ? 0 : chosen + 1} aria-valuetext={`${title}: ${said}`} onChange={({ target }) => setChosen(target.value === "0" ? null : Number(target.value) - 1)} />
            {/* Über dem Ring, damit die Mitte zum Ganzen zurückführt und beim Wischen die Seite rollt. */}
            <button type="button" className={styles.center} aria-disabled={chosen === null || undefined} onClick={() => setChosen(null)} aria-label="Ganzen Tag zeigen" />
          </>
        )}
      </div>
      {/* Dasselbe wie in der Mitte, aber in Schrift, die mit der Einstellung des Geräts wächst. */}
      <p className={styles.readout}>{title}{now.pulse && now.pulse.average !== null && `, Puls im Schnitt ${whole(now.pulse.average)}`}</p>
      <dl className={styles.facts}>
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || <><span aria-hidden="true">–</span><span className={styles.hidden}>kein Wert</span></>}</dd></div>)}
      </dl>
    </>
  );
}
