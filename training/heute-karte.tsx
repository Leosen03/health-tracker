"use client";

import Link from "next/link";
import { useToday } from "../gewohnheiten/haken";
import type { DayValue } from "../heute/rechnen";
import { Loading, Notice, Skeleton } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { forecast } from "./ablauf";
import type { Workout } from "./eingabe";
import { useSetup } from "./einstellungen";
import { Body } from "./figur";
import { type WeekDay, doneLoad, trainingToday } from "./heute";
import styles from "./heute-karte.module.css";
import { Board, MonthTile, RunsTile, WeightTile } from "./kacheln";
import { type Body as BodyData, burned } from "./kalorien";
import { useBody } from "./koerperdaten";
import { planLoad, topMuscles } from "./last";
import { muscles } from "./muskeln";
import { type Plan, toProgram } from "./plaene";
import { PATH, dayHref, daysOf, findDay, minutesOf, partsOf, programs, startHref } from "./programme";
import { useOutbox } from "./senden";
import type { TrainingGoals } from "./tagesziele";
import stage from "./training.module.css";
import { sessionOf, weekdays } from "./woche";

const stateOf = ({ trained, planned, state }: WeekDay) => (trained ? "trainiert" : planned && state !== "past" ? "geplant" : undefined);

/** Montag bis Sonntag: geschafft, noch geplant oder frei. */
function Week({ week }: { week: WeekDay[] }) {
  const said = week.flatMap((day) => (stateOf(day) ? [`${weekdays[day.weekday]} ${stateOf(day)}`] : []));
  return (
    <div className={styles.week} role="img" aria-label={`Diese Woche: ${said.join(", ") || "nichts geplant"}`}>
      {week.map((day) => (
        <span key={day.weekday} data-now={day.state === "now" || undefined}>
          {weekdays[day.weekday]!.slice(0, 2)}
          <i data-state={stateOf(day)}>{day.trained && <Icon name="tick" />}</i>
        </span>
      ))}
    </div>
  );
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
/** Auch was noch auf dem Gerät wartet, ist geschafft. */
function useDone(person: string, workouts: Workout[] | null) {
  const { waiting } = useOutbox(person);
  const own = waiting.filter(({ refused }) => !refused).map(({ workout }) => workout);
  return [...own, ...(workouts ?? []).filter(({ id }) => !own.some((other) => other.id === id))];
}

/** Was heute im Training dransteht. Plan, Tage und Dauer sind dieselben wie auf der Trainingsseite. */
export function TodayTraining({ person, first, tab, workouts, plans, goals }: { person: string; first: string; tab: BodyData | null; workouts: Workout[] | null; plans: Plan[] | null; goals: TrainingGoals | null }) {
  const today = useToday(first);
  const { goal, days, minutes, ready } = useSetup(person, goals?.goal);
  const [body] = useBody(person, tab);
  const done = useDone(person, workouts);
  const { program } = findDay(null, null, [...(plans ?? []).map(toProgram), ...programs]);
  const found = trainingToday(done, days, program, today);
  // Sonst stünde kurz das Training eines anderen Tages da.
  if (!ready) return <Loading><Skeleton height={620} /></Loading>;
  // Ohne die eigenen Pläne wäre es womöglich das falsche Training.
  if (!plans && found.kind !== "done") return <Notice tone="low">Dein Trainingsplan lässt sich gerade nicht laden.</Notice>;
  const day = found.kind === "planned" ? found.day : found.next.day;
  const items = sessionOf(program, day, goal, minutes);
  const { work, sets } = partsOf(items);
  const load = found.kind === "done" ? doneLoad(found.workouts) : planLoad(items);
  const next = `${daysOf(program)[found.next.day]!.name}, ${found.next.when}`;
  const main = topMuscles(load, 3).map((muscle) => muscles[muscle]).join(", ");
  const spent = found.kind === "done" ? found.workouts : [];
  const kcal = spent.reduce((sum, workout) => sum + (workout.kcal ?? 0), 0);
  return (
    <section className={`${stage.stage} ${styles.today}`} aria-labelledby="training-heute" data-kind={found.kind}>
      <Week week={found.week} />
      <div className={stage.figure}><Body load={load} /></div>
      <div className={stage.stageText}>
        {found.kind === "done" ? (
          <>
            <p>Training geschafft</p>
            <h2 id="training-heute">{[...new Set(spent.map(({ name }) => name))].join(" und ")}</h2>
            <p>{Math.max(Math.round(spent.reduce((sum, { seconds }) => sum + seconds, 0) / 60), 1)} Minuten{kcal > 0 && `, etwa ${kcal} kcal`}</p>
            {plans && <p>Als Nächstes: {next}</p>}
          </>
        ) : (
          <>
            <p>{found.kind === "planned" ? "Heute steht Training an" : "Heute ist Pause. Als Nächstes:"}</p>
            <h2 id="training-heute">{found.kind === "planned" ? daysOf(program)[day]!.name : next}</h2>
            <p>{plural(work.length, "Übung", "Übungen")}, {plural(sets, "Satz", "Sätze")}, etwa {minutesOf(items)} Minuten</p>
            {body && <p className={stage.forecast}>Etwa {Math.round(burned(forecast(items), body).total / 10) * 10} kcal</p>}
            {main && <p>Vor allem {main}</p>}
          </>
        )}
      </div>
      {found.kind === "planned" && <Link className={stage.go} href={startHref(program.key, day)}>Training starten</Link>}
      <Link className={styles.quiet} href={found.kind === "done" ? PATH : dayHref(program.key, day)}>{found.kind === "done" ? "Zum Training" : "Training ansehen"}</Link>
      {!workouts && <Notice>Deine gespeicherten Trainings lassen sich gerade nicht laden.</Notice>}
    </section>
  );
}

/** Trainings und Läufe als Kacheln. */
export function TrainingWeek({ person, first, workouts, goals }: { person: string; first: string; workouts: Workout[] | null; goals: TrainingGoals | null }) {
  const today = useToday(first);
  const { days } = useSetup(person, goals?.goal);
  const done = useDone(person, workouts);
  return <Board label="Trainingswoche"><MonthTile workouts={workouts && done} today={today} planned={days.length} /><RunsTile workouts={workouts && done} today={today} goals={goals} /></Board>;
}

export function WeightNow({ first, weights }: { first: string; weights: DayValue[] | null }) {
  return <Board label="Körpergewicht"><WeightTile weights={weights} today={useToday(first)} /></Board>;
}
