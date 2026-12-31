"use client";

import { useState } from "react";
import { Card, Empty, Notice, Section } from "../ui/bausteine";
import { type Feel, type LoadWeek, compare, timeText } from "./belastung";
import styles from "./rekorde.module.css";
import { WeekSlider } from "./wochenwahl";

const feels: Record<Feel, { name: string; at: number }> = { good: { name: "Gut", at: 178 }, normal: { name: "Normal", at: 191 }, low: { name: "Niedrig", at: 204 } };
const [WIDTH, FLOOR, TOP] = [327, 156, 8];
const dateOf = (week: string, month: "short" | "long") => new Date(`${week}T00:00:00Z`).toLocaleDateString("de-DE", { day: "numeric", month, timeZone: "UTC" });

/** Trainingszeit je Woche, darunter die Erholung derselben Woche. */
export function LoadView({ weeks }: { weeks: LoadWeek[] | null }) {
  const [chosen, setChosen] = useState<string>();
  if (!weeks) return <Notice tone="bad">Deine Trainings lassen sich gerade nicht laden.</Notice>;
  if (weeks.every(({ minutes }) => !minutes)) return <Empty icon="pulse" title="Kein Training in den letzten zwölf Wochen">Nach dem nächsten steht hier deine Trainingszeit pro Woche, neben deiner Erholung.</Empty>;
  const last = weeks.length - 1;
  const found = weeks.findIndex(({ week }) => week === chosen);
  const index = found < 0 ? last : found;
  const one = weeks[index]!;
  const name = index === last ? "Diese Woche" : index === last - 1 ? "Letzte Woche" : `Woche ab ${dateOf(one.week, "long")}`;
  const verdict = compare(one, index === last);
  const most = Math.max(...weeks.map(({ minutes }) => minutes), ...weeks.map(({ band }) => band?.high ?? 0));
  const y = (minutes: number) => FLOOR - (minutes / most) * (FLOOR - TOP);
  const step = WIDTH / weeks.length;
  const x = (at: number) => step * (at + 0.5);
  const known = weeks.flatMap(({ feel }, at) => (feel ? [{ feel, at }] : []));
  const feel = one.feel && feels[one.feel].name;
  return (
    <>
      <section className={styles.weeks} aria-label="Belastung je Woche">
        <div className={styles.head}>
          <p aria-live="polite"><span>{name}</span><strong>{timeText(one.minutes)}</strong>{verdict && <span className={styles.verdict} data-more={verdict.more || undefined}>{verdict.text}</span>}</p>
        </div>
        <WeekSlider tall count={weeks.length} index={index} text={`${name}: ${timeText(one.minutes)}${verdict ? `, ${verdict.text}` : ""}${feel ? `, Erholung ${feel}` : ""}`} onChoose={(next) => setChosen(weeks[next]!.week)}>
          <svg viewBox={`0 0 ${WIDTH} ${known.length ? 214 : FLOOR}`} aria-hidden="true">
            <defs><linearGradient id="glut" x2="0" y2="1"><stop stopColor="#ffd27a" /><stop offset="1" stopColor="#ff7a3d" /></linearGradient></defs>
            {one.band && <rect className={styles.band} width={WIDTH} y={y(one.band.high)} height={y(one.band.low) - y(one.band.high)} rx="8" />}
            {weeks.map(({ week, minutes }, at) => <rect key={week} className={styles.bar} data-on={at === index || undefined} x={x(at) - 8.5} y={Math.min(y(minutes), FLOOR - 3)} width="17" height={Math.max(FLOOR - y(minutes), 3)} rx={Math.min(6, Math.max(FLOOR - y(minutes), 3) / 2)} />)}
            {known.slice(1).map(({ at, feel: level }, index) => { const before = known[index]!; return before.at === at - 1 && <line key={at} className={styles.link} x1={x(before.at)} y1={feels[before.feel].at} x2={x(at)} y2={feels[level].at} />; })}
            {known.map(({ at, feel: level }) => <circle key={at} className={styles.feel} data-feel={level} cx={x(at)} cy={feels[level].at} r={at === index ? 6.5 : 4.5} />)}
          </svg>
        </WeekSlider>
        <p className={styles.axis} aria-hidden="true"><span>{dateOf(weeks[0]!.week, "short")}</span><span>Diese Woche</span></p>
        {known.length > 0 && <ul role="list" className={styles.key} aria-label="Erholung">{(["good", "normal", "low"] as const).map((level) => <li key={level} data-feel={level}>{feels[level].name}</li>)}</ul>}
      </section>
      <p className={styles.foot}>{known.length ? "Säulen zeigen deine Trainingszeit, Punkte deine Erholung in derselben Woche." : "Säulen zeigen deine Trainingszeit. Deine Erholung kommt dazu, sobald genug Werte von deiner Uhr da sind."} {one.band ? "Das helle Band ist dein üblicher Bereich aus den acht Wochen davor." : "Nach vier Wochen mit Trainings kommt dein üblicher Bereich dazu."}</p>
      <Section title={name}>
        <Card>
          <dl className={styles.facts}>
            <div><dt>Krafttraining</dt><dd>{one.strength.count ? `${one.strength.count} Mal, ${timeText(one.strength.minutes)}` : "Keins"}</dd></div>
            <div><dt>Laufen</dt><dd>{one.runs.count ? `${one.runs.count} Mal, ${timeText(one.runs.minutes)}` : "Keins"}</dd></div>
            <div><dt>Erholung</dt><dd>{feel ?? "Zu wenige Werte"}</dd></div>
            {one.band && <div><dt>Üblich bei dir</dt><dd>{timeText(one.band.low)} bis {timeText(one.band.high)}</dd></div>}
          </dl>
        </Card>
      </Section>
    </>
  );
}
