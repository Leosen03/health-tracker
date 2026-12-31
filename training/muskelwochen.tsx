"use client";

import { type CSSProperties, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { Section } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { Body } from "./figur";
import { type Progress, mondayOf } from "./fortschritt";
import { type Load, type Muscle, muscleKeys, muscles } from "./muskeln";
import styles from "./rekorde.module.css";
import { type MuscleWeek, muscleWeeks } from "./wochen";

const FIRST = 5;
const short = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });
const at = (day: string) => new Date(`${day}T00:00:00Z`);
const number = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const setsText = (value: number) => `${number(value)} ${value === 1 ? "Satz" : "Sätze"}`;

/** Eine Säule je Woche. Die Zahl dazu steht immer als Text daneben. */
const Bars = ({ values, chosen }: { values: number[]; chosen: number }) => {
  const most = Math.max(...values, 1);
  return <>{values.map((value, index) => <i key={index} data-on={index === chosen || undefined} style={{ "--share": value / most } as CSSProperties} />)}</>;
};

/** Welche Muskeln in welcher Woche dran waren: die Figur, eine Säule je Woche und die Liste der Muskeln. */
export function MuscleWeeks({ progress, today, days }: { progress: Progress[]; today: string; days: number }) {
  const weeks = useMemo(() => muscleWeeks(progress, today, days), [progress, today, days]);
  const last = weeks.length - 1;
  // Am Montag wäre die laufende Woche noch leer. Dann steht zuerst die letzte mit Training da.
  const [chosen, setChosen] = useState<string>();
  const [picked, setPicked] = useState<Muscle | null>(null);
  const [all, setAll] = useState(false);
  const [playing, setPlaying] = useState(false);
  const found = weeks.findIndex(({ week }) => week === chosen);
  const index = found >= 0 ? found : Math.max(weeks.findLastIndex(({ sets }) => sets > 0), 0);
  const drag = useRef<{ from: number; on: boolean }>(null);
  const week = weeks[index]!;

  useEffect(() => {
    if (!playing) return;
    // Höchstens drei Wechsel je Sekunde, sonst flackert die Figur. Bei weniger Bewegung springt sie und braucht mehr Ruhe.
    const pace = matchMedia("(prefers-reduced-motion: reduce)").matches ? 900 : Math.max(7000 / weeks.length, 340);
    const timer = setTimeout(() => (index >= last ? setPlaying(false) : setChosen(weeks[index + 1]!.week)), pace);
    return () => clearTimeout(timer);
  }, [playing, index, last, weeks]);

  const amount = (one: MuscleWeek, muscle: Muscle | null) => (muscle ? one.muscles[muscle] ?? 0 : one.sets);
  // Alle Wochen haben denselben Maßstab, damit eine schwache Woche auch schwach glüht.
  const load = useMemo((): Load => {
    const most = Math.max(...weeks.flatMap(({ muscles: one }) => Object.values(one)), 1);
    return Object.fromEntries((picked ? [picked] : muscleKeys).map((muscle) => [muscle, (week.muscles[muscle] ?? 0) / most]));
  }, [weeks, week, picked]);
  const ranked = useMemo(() => {
    const total = (muscle: Muscle) => weeks.reduce((sum, one) => sum + (one.muscles[muscle] ?? 0), 0);
    return muscleKeys.map((muscle) => ({ muscle, total: total(muscle) })).sort((a, b) => b.total - a.total).map(({ muscle }) => muscle);
  }, [weeks]);

  const now = mondayOf(today);
  const when = week.week === now ? "diese Woche" : index === last - 1 && weeks[last]!.week === now ? "letzte Woche" : `Woche ab ${long.format(at(week.week))}`;
  const choose = (next: number) => {
    setPlaying(false);
    setChosen(weeks[Math.min(Math.max(next, 0), last)]!.week);
  };
  const slide = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    choose(Math.floor(((event.clientX - box.left) / box.width) * weeks.length));
  };
  const pick = (muscle: Muscle) => setPicked(picked === muscle ? null : muscle);
  return (
    <>
      <section className={styles.weeks} aria-label="Muskeln je Woche">
        <div className={styles.head}>
          <p><span>{picked ? `${muscles[picked]}, ${when}` : when[0]!.toUpperCase() + when.slice(1)}</span><strong>{setsText(amount(week, picked))}</strong></p>
          <button type="button" aria-label={playing ? "Anhalten" : "Wochen abspielen"} onClick={() => { if (!playing && index >= last) setChosen(weeks[0]!.week); setPlaying(!playing); }}><Icon name={playing ? "pause" : "play"} /></button>
        </div>
        <div className={styles.body}><Body load={load} onPick={pick} /></div>
        <div className={styles.slider} data-many={weeks.length > 20 || undefined}
          onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { from: event.clientX, on: false }; }}
          onPointerMove={(event) => {
            // Erst seitwärts wird gezogen. Wer hier nur die Seite rollt, behält seine Woche.
            if (drag.current && (drag.current.on ||= Math.abs(event.clientX - drag.current.from) > 6)) slide(event);
          }}
          onPointerUp={(event) => { if (drag.current) slide(event); drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}>
          <input type="range" aria-label="Woche" min={0} max={last} value={index} onChange={(event) => choose(Number(event.target.value))} aria-valuetext={`${when}: ${setsText(amount(week, picked))}`} />
          <Bars values={weeks.map((one) => amount(one, picked))} chosen={index} />
        </div>
        <p className={styles.axis} aria-hidden="true"><span>{short.format(at(weeks[0]!.week))}</span><span>{weeks[last]!.week === now ? "Diese Woche" : short.format(at(weeks[last]!.week))}</span></p>
      </section>
      <Section title="Deine Muskeln" footnote="Je heller ein Muskel glüht, desto mehr Sätze waren es in der gewählten Woche. Für helfende Muskeln zählt ein Satz halb.">
        <div className={styles.list}>
          <ul role="list" aria-label="Muskeln">
            {(all ? ranked : ranked.slice(0, FIRST)).map((muscle) => (
              <li key={muscle}>
                <button type="button" aria-pressed={picked === muscle} onClick={() => pick(muscle)}>
                  <span>{muscles[muscle]}</span>
                  <span className={styles.mini} data-many={weeks.length > 20 || undefined} aria-hidden="true"><Bars values={weeks.map((one) => one.muscles[muscle] ?? 0)} chosen={index} /></span>
                  <strong>{number(week.muscles[muscle] ?? 0)}<span className={styles.hidden}> {week.muscles[muscle] === 1 ? "Satz" : "Sätze"}</span></strong>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Weniger anzeigen" : `Alle ${ranked.length} Muskeln`}</button>
        </div>
      </Section>
    </>
  );
}
