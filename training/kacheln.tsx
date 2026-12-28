"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { onDay, sumDay } from "../ernaehrung/protokoll";
import { type DayValue, shiftDay } from "../heute/rechnen";
import { Icon } from "../ui/symbole";
import type { Board as Loaded } from "./daten";
import type { Workout } from "./eingabe";
import { type Point, type Trend, measureOf, seriesOf, trendOf } from "./fortschritt";
import { useNames } from "./namen";
import { PATH, type PlanItem, type Program } from "./programme";
import { kilos } from "./saetze";
import { adviceFor, adviceLines } from "./steigerung";
import styles from "./tafel.module.css";
import { favourites, monthOf, targetOf, weekOf } from "./tafel";
import type { TrainingGoals } from "./tagesziele";

const SUGGEST = `${PATH}/vorschlag`;
const whole = (value: number) => Math.round(value).toLocaleString("de-DE");
const signed = (value: number, digits: number) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${Math.abs(value).toLocaleString("de-DE", { maximumFractionDigits: digits })}`;
const date = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });
const dayName = (day: string, today: string) => (day === today ? "Heute" : day === shiftDay(today, -1) ? "Gestern" : date.format(new Date(`${day}T00:00:00Z`)));

export function Tile({ name, when, href, wide, children }: { name: string; when?: string; href?: string; wide?: boolean; children: ReactNode }) {
  const content = <><span className={styles.name}>{name}</span>{when && <span className={styles.when}>{when}</span>}{children}</>;
  return (
    <li className={wide ? styles.wide : undefined}>
      {href
        // Die Ernährung und das Gewicht sind eigene Bereiche, das Gewicht lädt eine eigene Seite.
        ? href.startsWith("/trends/gewicht") ? <a className={styles.tile} href={href}>{content}<span className={styles.more}><Icon name="next" /></span></a> : <Link className={styles.tile} href={href}>{content}<span className={styles.more}><Icon name="next" /></span></Link>
        : <div className={styles.tile}>{content}</div>}
    </li>
  );
}

/** Eine kleine Kurve ohne Achse. Die Zahlen stehen immer daneben. `at` sind die Stellen auf der Zeitachse. */
export function Spark({ values, at }: { values: number[]; at?: number[] }) {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  // Ein halbes Prozent mehr oder weniger soll nicht wie ein Sprung aussehen.
  const room = Math.max(high - low, Math.abs(high) * 0.05, 1e-6), middle = (low + high) / 2;
  const [first, last] = [at?.[0] ?? 0, at?.at(-1) ?? values.length - 1];
  const x = (index: number) => (last === first ? 100 : (((at?.[index] ?? index) - first) / (last - first)) * 100);
  const y = (value: number) => 50 + ((value - middle) / room) * 84;
  const line = values.map((value, index) => `${index ? "L" : "M"}${x(index).toFixed(2)} ${(100 - y(value)).toFixed(2)}`).join("");
  return (
    <span className={styles.spark} aria-hidden="true">
      {values.length > 1 && <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path data-area d={`${line}L100 108L0 108Z`} /><path d={line} /></svg>}
      <i style={{ left: `${x(values.length - 1)}%`, bottom: `${y(values.at(-1)!)}%` }} />
    </span>
  );
}

const words = { up: ["up", "Steigt"], flat: ["equal", "Stabil"], down: ["down", "Sinkt"] } as const;
export function TrendWord({ trend }: { trend: Trend }) {
  const [icon, word] = words[trend.level];
  return <span className={styles.trend} data-level={trend.level}><Icon name={icon} /><span>{word}, {signed(trend.share * 100, 0)} %</span></span>;
}

/** Womit zuletzt gearbeitet wurde: Gewicht, Wiederholungen oder Zeit. */
export const pointText = (exercise: string, { weight, reps, seconds }: Point) =>
  measureOf(exercise) === "seconds" ? `${seconds ?? 0} Sek.` : weight ? kilos(weight) : `${reps ?? 0} Wdh.`;

function Amount({ value, goal, unit, tint }: { value: number | null; goal: number | null; unit: string; tint: string }) {
  return (
    <span className={styles.foot}>
      {value === null ? <span className={styles.small}>Noch nichts eingetragen</span> : <span className={styles.big}>{whole(value)}{unit}</span>}
      {goal !== null && <span className={`${styles.bar} ${tint}`} aria-hidden="true">{value ? <i style={{ width: `${Math.min((value / goal) * 100, 100)}%` }} /> : null}</span>}
      <span className={styles.small}>{goal === null ? "Kein Ziel" : value !== null && value >= goal ? `Ziel ${whole(goal)}${unit} erreicht` : `von ${whole(goal)}${unit}`}</span>
    </span>
  );
}

const Lost = () => <span className={styles.foot}><span className={styles.small}>Gerade nicht zu laden</span></span>;

/** An welchen der letzten 30 Tage trainiert wurde. `planned` sind die Trainings pro Woche. */
export function MonthTile({ workouts, today, planned }: { workouts: Workout[] | null; today: string; planned: number }) {
  const month = monthOf(workouts ?? [], today);
  const trained = month.filter((day) => day.trained).length;
  return (
    <Tile name="Trainings" when="Letzte 30 Tage" href={`${PATH}/fortschritt`}>
      {!workouts ? <Lost /> : (
        <span className={styles.foot}>
          <span className={styles.month} role="img" aria-label={`An ${trained} von 30 Tagen trainiert.`}>{month.map(({ day, trained: on }) => <i key={day} data-on={on || undefined} />)}</span>
          <span className={styles.small}><strong>{weekOf(workouts, today).strength} von {planned}</strong> diese Woche</span>
        </span>
      )}
    </Tile>
  );
}

export function WeightTile({ weights, today }: { weights: DayValue[] | null; today: string }) {
  const [first, last] = [weights?.[0], weights?.at(-1)];
  const dayNumber = (day: string) => Date.parse(day) / 86_400_000;
  return (
    <Tile wide name="Körpergewicht" when="Letzte 30 Tage" href="/trends/gewicht">
      {!weights ? <Lost /> : !last ? <span className={styles.foot}><span className={styles.small}>Noch keine Messung in dieser Zeit.</span></span> : (
        <span className={`${styles.foot} ${styles.split} ${styles.green}`}>
          <span><span className={styles.big}>{kilos(last.value)}</span><br /><span className={styles.small}>{weights.length > 1 ? `${signed(last.value - first!.value, 1)} kg seit ${date.format(new Date(first!.day))}` : dayName(last.day, today)}</span></span>
          <Spark values={weights.map(({ value }) => value)} at={weights.map(({ day }) => dayNumber(day))} />
        </span>
      )}
    </Tile>
  );
}

export function RunsTile({ workouts, today, goals }: { workouts: Workout[] | null; today: string; goals: TrainingGoals | null }) {
  if (!workouts) return <Tile name="Läufe" when="Diese Woche"><Lost /></Tile>;
  const { runs } = weekOf(workouts, today);
  return (
    <Tile name="Läufe" when="Diese Woche" href={goals ? undefined : SUGGEST}>
      <span className={styles.foot}>
        {goals?.runs
          ? <><span className={styles.big}>{runs} von {goals.runs}</span><span className={styles.pips} aria-hidden="true">{Array.from({ length: goals.runs }, (_, index) => <i key={index} data-on={index < runs || undefined} />)}</span><span className={styles.small}>Locker, je {goals.runMinutes} Min.</span></>
          : <><span className={styles.big}>{runs}</span><span className={styles.small}>Kein Ziel</span></>}
      </span>
    </Tile>
  );
}

/** Reihe von Kacheln, auch außerhalb der Trainingsseite. */
export const Board = ({ label, children }: { label: string; children: ReactNode }) => <div className={styles.board}><ul role="list" aria-label={label} className={styles.tiles}>{children}</ul></div>;

/** Alles auf einen Blick: Essen, Trainings, Gewicht, Schritte und die wichtigsten Übungen. */
export function Tiles({ board: { food, foodGoals, steps, weights }, goals, workouts, today, planned, chosen, list, from }: {
  board: Loaded; goals: TrainingGoals | null; workouts: Workout[] | null; today: string;
  /** Trainings pro Woche. */ planned: number; /** Was der gewählte Plan vorsieht. */ chosen: PlanItem[]; list: Program[]; /** Plan und Tag für den Weg zurück. */ from: string;
}) {
  const nameOf = useNames();
  const eaten = food && sumDay(onDay(food, today).map(({ nutrients }) => nutrients));
  const now = new Date(`${today}T23:59:59Z`);
  const done = workouts ?? [];
  const walked = steps?.toSorted((a, b) => a.day.localeCompare(b.day)).at(-1);
  const [kcal, energy] = [eaten?.kcal.value ?? null, foodGoals?.kcal ?? null];
  return (
    <div className={styles.board}>
      <ul role="list" aria-label="Auf einen Blick" className={styles.tiles} data-dense>
        <Tile name="Kalorien" when="Heute" href={energy === null && foodGoals ? SUGGEST : "/eintragen/ernaehrung"}>
          {!eaten || !foodGoals ? <Lost /> : energy === null
            ? <span className={styles.foot}>{kcal !== null && <span className={styles.big}>{whole(kcal)}</span>}<span className={styles.small}>Noch kein Ziel. Lass es dir berechnen.</span></span>
            : (
              <span className={styles.foot}>
                <span className={styles.ring}>
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r="45" />
                    {kcal ? <circle cx="50" cy="50" r="45" pathLength="1" strokeDasharray={`${Math.min(kcal / energy, 1)} 1`} transform="rotate(-90 50 50)" /> : null}
                  </svg>
                  <span><strong>{kcal === null ? "–" : whole(kcal)}</strong><small>von {whole(energy)}</small></span>
                </span>
              </span>
            )}
        </Tile>
        <MonthTile workouts={workouts} today={today} planned={planned} />
        <WeightTile weights={weights} today={today} />
        {([["Eiweiß", "protein", styles.amber!], ["Kohlenhydrate", "carbohydrates", styles.violet!]] as const).map(([name, key, tint]) => (
          <Tile key={key} name={name} when="Heute" href="/eintragen/ernaehrung">{eaten && foodGoals ? <Amount value={eaten[key].value} goal={foodGoals[key]} unit=" g" tint={tint} /> : <Lost />}</Tile>
        ))}
        <Tile name="Schritte" when={walked && dayName(walked.day, today)} href={goals?.steps ? undefined : SUGGEST}>
          {!steps ? <Lost /> : walked ? <Amount value={walked.value} goal={goals?.steps ?? null} unit="" tint={styles.blue!} /> : <span className={styles.foot}><span className={styles.small}>{goals?.steps ? `Ziel ${whole(goals.steps)} am Tag. ` : ""}Noch keine Schritte von deiner Uhr.</span></span>}
        </Tile>
        <RunsTile workouts={workouts && done} today={today} goals={goals} />
        {favourites(done, today).map(({ exercise, points }) => {
          const series = seriesOf({ exercise, points }).map(({ value }) => value);
          const trend = trendOf(series);
          const target = targetOf(exercise, chosen, list);
          const advice = adviceFor(done, target, now);
          return (
            <Tile key={exercise} name={nameOf(exercise)} when={points.length > 1 ? `Letzte ${points.length} Trainings` : "Letztes Training"} href={`${PATH}/uebungen/${exercise}?von=${from}`}>
              <span className={`${styles.foot} ${styles.yellow}`}>
                {series.length > 0 && <Spark values={series} />}
                <span className={styles.big}>{pointText(exercise, points.at(-1)!)}</span>
                {trend && <TrendWord trend={trend} />}
                {advice && <span className={styles.advice}>Nächstes Mal:{adviceLines(advice, target).map((line) => <Fragment key={line}>{" "}<br />{line}</Fragment>)}</span>}
              </span>
            </Tile>
          );
        })}
      </ul>
    </div>
  );
}

