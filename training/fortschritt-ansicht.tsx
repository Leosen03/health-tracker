"use client";

import { useState } from "react";
import chart from "../diagramme/diagramme.module.css";
import { Plot } from "../diagramme/flaeche";
import { type Format, axisOf, formatValue } from "../diagramme/werte";
import { useToday } from "../gewohnheiten/haken";
import { Card, Empty, Notice, Section } from "../ui/bausteine";
import { Choices } from "../ui/auswahl";
import { useSetup } from "./einstellungen";
import type { Workout } from "./eingabe";
import { type Point, type Progress, cutOff, measureOf, seriesOf, since, trendOf, volumeOf } from "./fortschritt";
import { Records } from "./bestleistungen";
import { Spark, Tile, TrendWord, pointText } from "./kacheln";
import { MuscleWeeks } from "./muskelwochen";
import { useNames } from "./namen";
import { type Plan, toProgram } from "./plaene";
import { PATH, daysOf, findDay, programs } from "./programme";
import type { RecordOf } from "./rekorde";
import { adviceFor, adviceLines } from "./steigerung";
import { targetOf } from "./tafel";
import tiles from "./tafel.module.css";
import styles from "./training.module.css";
import { sessionOf } from "./woche";
import type { Goal } from "./ziel";

const spans = [{ value: 90, label: "90 Tage" }, { value: 365, label: "365 Tage" }];
const short = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const at = (day: string) => new Date(`${day}T00:00:00Z`);

type Measure = "best" | "weight" | "reps" | "seconds";
const measures: Record<Measure, { name: string; format: Format }> = {
  best: { name: "Geschätztes Maximum", format: { unit: "kg", digits: 1 } },
  weight: { name: "Schwerster Satz", format: { unit: "kg", digits: 1 } },
  reps: { name: "Beste Wiederholungen", format: { unit: "Wdh." } },
  seconds: { name: "Längste Zeit", format: { unit: "Sek." } },
};

/** Eine Linie oder Säulen mit Beschriftung an drei Stellen und derselben Reihe als Tabelle. */
function Curve({ title, rows, shape, format, summary, column }: { title: string; rows: { day: string; value: number; label: string }[]; shape: "line" | "bars"; format: Format; summary: { text: string; label: string }; column: string }) {
  const marks = rows.length < 4 ? [0, rows.length - 1] : [0.12, 0.5, 0.88].map((share) => Math.round(share * (rows.length - 1)));
  const points = rows.map(({ day, value, label }, index) => ({ key: day, label, value, text: formatValue(value, format), ...(marks.includes(index) && { tick: short.format(at(day)), minorTick: index === marks[1] && marks.length > 2 }) }));
  return (
    <section className={`${chart.card} ${styles.curve}`} aria-label={title}>
      <Plot key={`${title} ${rows[0]!.day}`} title={title} shape={shape} points={points} ticks={axisOf(rows.map(({ value }) => value), shape === "bars", format)} summary={summary} />
      <details className={chart.table}>
        <summary>Als Tabelle</summary>
        <table>
          <thead><tr><th scope="col">{column}</th><th scope="col">{title}</th></tr></thead>
          <tbody>{points.toReversed().map(({ key, label, text }) => <tr key={key}><th scope="row">{label}</th><td>{text}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}

const LOST = "Dein Verlauf lässt sich gerade nicht laden. Versuch es später noch einmal.";
const needs = (count: number) => (count === 1 ? "Noch 1 Training bis zum Trend." : `Noch ${count} Trainings bis zum Trend.`);

/** Alle benutzten Übungen über 90 oder 365 Tage. */
export function ProgressView({ progress, records, today: first }: { progress: Progress[] | null; records: RecordOf[]; today: string }) {
  const today = useToday(first);
  const nameOf = useNames();
  const [span, setSpan] = useState(90);
  if (!progress) return <Notice tone="bad">{LOST}</Notice>;
  if (!progress.length && !records.length) return <Empty icon="chart" title="Noch kein Verlauf">Trag beim Training Gewicht und Wiederholungen ein. Ab dem ersten Training erscheint hier jede Übung, ab dem vierten auch, ob du stärker wirst.</Empty>;
  const shown = since(progress, cutOff(today, span)).map((one) => {
    const series = seriesOf(one);
    return { ...one, series, trend: trendOf(series.map(({ value }) => value)) };
  });
  const [rated, up] = [shown.filter(({ trend }) => trend), shown.filter(({ trend }) => trend?.level === "up")];
  // Ganze Wochen: Eine angeschnittene erste sähe aus wie eine schwache.
  const weeks = volumeOf(progress, today, span);
  const moved = weeks.reduce((sum, { value }) => sum + value, 0);
  return (
    <>
      <div className={styles.programs}><Choices legend="Zeitraum" name="zeitraum" options={spans} chosen={span} onChoose={setSpan} /></div>
      {shown.length > 0 && <MuscleWeeks key={span} progress={progress} today={today} days={span} />}
      <Records records={records} today={today} />
      {!shown.length ? <Notice>In den letzten {span} Tagen gibt es keine Sätze. Im längeren Zeitraum steht vielleicht mehr.</Notice> : (
        <>
          <Section title={rated.length ? `${up.length} von ${rated.length} Übungen steigen` : "Deine Übungen"} footnote="Bei Gewichten zählt das geschätzte Maximum für eine Wiederholung. So steigt die Kurve auch, wenn du mit gleichem Gewicht mehr schaffst. Ab vier Trainings gibt es einen Trend.">
            <div className={tiles.board}>
              <ul role="list" aria-label="Übungen" className={tiles.tiles}>
                {shown.map(({ exercise, points, series, trend }) => (
                  <Tile key={exercise} wide name={nameOf(exercise)} when={`${points.length} ${points.length === 1 ? "Training" : "Trainings"}`} href={`${PATH}/uebungen/${exercise}`}>
                    <span className={`${tiles.foot} ${tiles.split} ${tiles.yellow}`}>
                      <span><span className={tiles.big}>{pointText(exercise, points.at(-1)!)}</span><br />{trend ? <TrendWord trend={trend} /> : <span className={tiles.small}>{series.length ? needs(4 - series.length) : "Noch kein Gewicht eingetragen."}</span>}</span>
                      {series.length > 0 && <Spark values={series.map(({ value }) => value)} at={series.map(({ day }) => at(day).getTime())} />}
                    </span>
                  </Tile>
                ))}
              </ul>
            </div>
          </Section>
          {moved > 0 && (
            <Section title="Bewegtes Gewicht pro Woche" footnote="Gewicht mal Wiederholungen, über alle Sätze zusammengezählt. Übungen ohne Gewicht fehlen darin.">
              <Curve title="Bewegtes Gewicht" column="Woche ab" shape="bars" format={{ unit: "kg" }} rows={weeks.map(({ week, value }) => ({ day: week, value: Math.round(value), label: `Woche ab ${long.format(at(week))}` }))} summary={{ text: formatValue(moved, { unit: "kg" }), label: `In ${weeks.length} Wochen zusammen` }} />
            </Section>
          )}
        </>
      )}
      <Section title="Wie du stärker wirst">
        <Card><p>Muskeln wachsen, wenn sie nach und nach mehr leisten müssen. Erst sammelst du Wiederholungen bis zur oberen Zahl, dann kommt ein kleiner Schritt Gewicht dazu. Den schlägt die App vor, übernehmen musst du ihn selbst. Schlaf, Eiweiß und Pausen gehören genauso dazu, und an manchen Tagen geht weniger.</p></Card>
      </Section>
    </>
  );
}

/** Verlauf und Empfehlung auf der Seite einer Übung. */
export function ExerciseProgress({ exercise, points, today: first, person, goal: stored, plans, plan, day, workouts }: {
  exercise: string; points: Point[] | null; today: string; person: string; goal: Goal | null; plans: Plan[]; /** Woher man kommt. */ plan: string; day: number; workouts: Workout[];
}) {
  const today = useToday(first);
  const { goal, minutes } = useSetup(person, stored);
  // Ziel und Dauer ändern Sätze und Wiederholungen und liegen auf dem Gerät. So steht hier dieselbe Empfehlung wie auf der Trainingsseite.
  const list = [...plans.map(toProgram), ...programs];
  const program = findDay(plan, null, list).program;
  const chosen = [day, ...daysOf(program).keys()].flatMap((index) => sessionOf(program, index, goal, minutes));
  const target = targetOf(exercise, chosen, list);
  const advice = workouts.length ? adviceFor(workouts, target, new Date(`${today}T23:59:59Z`)) : null;
  const [span, setSpan] = useState(90);
  const usual = measureOf(exercise);
  const [measure, setMeasure] = useState<Measure>(usual);
  const one = { exercise, points: (points ?? []).filter(({ day }) => day >= cutOff(today, span)) };
  const series = seriesOf(one, measure);
  const trend = trendOf(series.map(({ value }) => value));
  const { name, format } = measures[measure];
  return (
    <Section title="Dein Fortschritt" footnote={measure === "best" && series.length > 0 ? "Aus Gewicht und Wiederholungen geschätzt, nach der Formel von Epley. Jeder Punkt ist ein Training." : undefined}>
      {!points ? <Notice tone="bad">{LOST}</Notice> : !points.length ? <Card><p>Nach dem ersten Training mit dieser Übung siehst du hier deine Kurve.</p></Card> : (
        <div className={styles.progressBox}>
          {advice && <div className={styles.tip}><p>Nächstes Mal</p>{adviceLines(advice, target).map((line) => <p key={line}><strong>{line}</strong></p>)}<p>{advice.why}</p></div>}
          <Choices legend="Zeitraum" name="zeitraum" options={spans} chosen={span} onChoose={setSpan} />
          {usual === "best" && <Choices legend="Was zeigen?" name="mass" options={[{ value: "best", label: "Maximum" }, { value: "weight", label: "Gewicht" }, { value: "reps", label: "Wdh." }] satisfies { value: Measure; label: string }[]} chosen={measure} onChoose={setMeasure} />}
          {series.length
            ? <Curve title={name} column="Tag" shape="line" format={format} rows={series.map(({ day, value }) => ({ day, value, label: long.format(at(day)) }))}
                summary={{ text: formatValue(series.at(-1)!.value, format), label: trend ? `${trend.level === "up" ? "Steigt" : trend.level === "down" ? "Sinkt" : "Stabil"}, ${trend.change > 0 ? "+" : trend.change < 0 ? "−" : "±"}${formatValue(Math.abs(trend.change), format)}` : needs(4 - series.length) }} />
            : <Card><p>In diesem Zeitraum gibt es dazu keine Werte.</p></Card>}
        </div>
      )}
    </Section>
  );
}
