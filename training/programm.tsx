"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useToday } from "../gewohnheiten/haken";
import { ButtonLink, Actions, Card, Section } from "../ui/bausteine";
import { Choices } from "../ui/auswahl";
import { Sheet } from "../ui/blatt";
import { List, Notice, Row } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import type { Board } from "./daten";
import type { Workout } from "./eingabe";
import { Body } from "./figur";
import { forecast } from "./ablauf";
import { Setup, useSetup } from "./einstellungen";
import { TrainingHabit } from "./gewohnheit";
import { type Body as BodyData, burned } from "./kalorien";
import { BodySheet, useBody } from "./koerperdaten";
import { Tiles } from "./kacheln";
import { RunSheet } from "./lauf";
import { muscleSets, planLoad, topMuscles } from "./last";
import { type Muscle, muscles } from "./muskeln";
import { useNames } from "./namen";
import { type Plan, toProgram } from "./plaene";
import { PATH, type Part, amountText, dayHref, daysOf, findDay, minutesOf, partsOf, programs, startHref } from "./programme";
import { useOutbox } from "./senden";
import { adviceFor, adviceText } from "./steigerung";
import type { TrainingGoals } from "./tagesziele";
import styles from "./training.module.css";
import { History } from "./verlauf";
import { nextSlot, rotationOf, sessionOf, weekPlan, weekdayOf, weekdays } from "./woche";

const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

function Steps({ parts, from, numbered, workouts, today }: { parts: Part[]; from: string; numbered?: boolean; workouts?: Workout[]; today?: string }) {
  const nameOf = useNames();
  const now = new Date(`${today}T23:59:59Z`);
  return (
    <ol role="list" className={styles.steps}>
      {parts.map(({ item, exercise }, index) => {
        const advice = workouts && adviceFor(workouts, item, now);
        return (
        <li key={exercise.key}>
          <Link href={`${PATH}/uebungen/${exercise.key}?von=${from}`}>
            {numbered && <span className={styles.number} aria-hidden="true">{index + 1}</span>}
            <span className={styles.stepText}>
              <span className={styles.stepName}>{nameOf(exercise.key)}</span>
              <span className={styles.stepAmount}>{amountText(item, exercise)}</span>
              {advice?.change ? <span className={styles.stepAdvice} data-less={advice.change < 0 || undefined}><Icon name={advice.change > 0 ? "up" : "down"} />{adviceText(advice)}</span> : null}
            </span>
            <Icon name="next" className={styles.next} />
          </Link>
        </li>
        );
      })}
    </ol>
  );
}

type Shown = { program: string; /** Angetippter Wochentag. */ weekday?: number; /** Tag des Programms aus der Adresse. */ day?: number };

/** Eigene Pläne und die fertigen Programme. Plan und Tag stehen in der Adresse, damit „Zurück“ wieder dort landet. Ohne Tag erscheint das nächste Training. */
export function ProgramView({ person, today: first, tab, workouts, habits, plans, goals, board }: { person: string; today: string; tab: BodyData | null; workouts: Workout[] | null; habits: string[] | null; plans: Plan[] | null; goals: TrainingGoals | null; board: Board }) {
  const query = useSearchParams();
  const today = useToday(first);
  const setup = useSetup(person, goals?.goal);
  const outbox = useOutbox(person);
  // Ohne Angabe in der Adresse gilt der neueste eigene Plan.
  const list = [...(plans ?? []).map(toProgram), ...programs];
  const { goal, days, minutes } = setup;
  const [body, setBody] = useBody(person, tab);
  const [shown, setShown] = useState((): Shown => {
    const { program, day } = findDay(query.get("plan"), query.get("tag"), list);
    return { program: program.key, ...(query.has("tag") && { day }) };
  });
  const { program } = findDay(shown.program, null, list);
  const rotation = rotationOf(days, program);
  const slots = weekPlan(days, today, rotation);
  const slot = slots.find(({ weekday }) => weekday === shown.weekday) ?? (shown.day === undefined ? nextSlot(slots, today) : slots.find(({ day }) => day === shown.day));
  // Einen eigenen Tag kann es nach dem Bearbeiten nicht mehr geben.
  const day = Math.min(slot?.day ?? shown.day!, daysOf(program).length - 1);
  const { name } = daysOf(program)[day]!;
  const items = sessionOf(program, day, goal, minutes);
  const load = planLoad(items);
  const { warmup, work, finish, stretch, sets } = partsOf(items);
  // Auch was noch auf dem Gerät wartet, zählt schon mit.
  const done = [...outbox.waiting.filter(({ refused }) => !refused).map(({ workout }) => workout), ...(workouts ?? [])].filter(({ id }, index, all) => all.findIndex((other) => other.id === id) === index);
  // Im Schnitt über mehrere Wochen, weil der Plan weiterwandern kann.
  const week = Object.entries(muscleSets(rotation.flatMap((index) => sessionOf(program, index, goal, minutes)))).map(([muscle, count]) => [muscle, (count * days.length) / rotation.length] as [Muscle, number]);
  const most = Math.max(...week.map(([, count]) => count));
  const from = `${program.key}-${day + 1}`;
  const chosen = [items, ...daysOf(program).map((_, index) => sessionOf(program, index, goal, minutes))].flat();
  /** Ein anderer Plan hat andere Tage. Der Wochentag bleibt, wenn einer gewählt war. */
  const change = (key: string) => {
    const other = findDay(key, null, list).program;
    const next = weekPlan(days, today, rotationOf(days, other)).find(({ weekday }) => weekday === slot?.weekday);
    if (next || shown.day! < daysOf(other).length) return go(key, next);
    setShown({ program: key });
    window.history.replaceState(null, "", `${PATH}?plan=${key}`);
  };
  const go = (key: string, next: { weekday: number; day: number } | undefined) => {
    setShown({ program: key, ...(next ? { weekday: next.weekday } : { day }) });
    window.history.replaceState(null, "", dayHref(key, next?.day ?? day));
  };
  // Mit neuen Tagen zählt wieder das nächste Training.
  const setDays: typeof setup.setDays = (next) => {
    setShown({ program: program.key });
    window.history.replaceState(null, "", `${PATH}?plan=${program.key}`);
    setup.setDays(next);
  };

  return (
    <>
      <div className={styles.programs}>
        <Choices legend={plans?.length ? "Welcher Plan?" : "Wo trainierst du?"} name="programm" options={list.map(({ key, name }) => ({ value: key, label: name }))} chosen={program.key} onChoose={change} />
        <Setup {...setup} setDays={setDays} own={program.own && { name: program.name, count: program.days.length }}>
          {program.own && <ButtonLink href={`${PATH}/plan/${program.key}`}>Bearbeiten</ButtonLink>}
          <Sheet icon="add" label="Neuer Plan" title="Neuer Plan">
            <List label="Neuer Plan">
              <Row name="Vorschlagen lassen" detail="Nach Ziel, Ort und Zeit. Mit Kalorien, Schritten und Läufen." badge={{ icon: "star", color: "#bf4009" }} href={`${PATH}/vorschlag`} />
              <Row name="Selbst zusammenstellen" detail="Leer anfangen oder ein fertiges Programm anpassen." badge={{ icon: "pen", color: "#5856d6" }} href={`${PATH}/plan/neu`} />
            </List>
          </Sheet>
        </Setup>
        {!plans && <Notice>Deine eigenen Pläne lassen sich gerade nicht laden. Die fertigen Programme gehen trotzdem.</Notice>}
      </div>

      <section className={styles.stage} aria-labelledby="tag">
        <fieldset className={styles.days} style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}>
          <legend className={styles.hidden}>Trainingstag</legend>
          {slots.map((one) => (
            <label key={one.weekday}>
              <input type="radio" name="tag" aria-label={`${weekdays[one.weekday]}, ${daysOf(program)[one.day]!.name}`} checked={one === slot} onChange={() => go(program.key, one)} />
              {weekdays[one.weekday]!.slice(0, 2)}
            </label>
          ))}
        </fieldset>
        <div className={styles.figure}><Body load={load} /></div>
        <div className={styles.stageText} aria-live="polite">
          <p>{slot ? `${weekdays[slot.weekday]}${slot.weekday === weekdayOf(today) ? ", heute" : ""}` : "Diese Woche nicht dran"}</p>
          <h2 id="tag">{name}</h2>
          <p>{work.length} {work.length === 1 ? "Übung" : "Übungen"}, {sets} {sets === 1 ? "Satz" : "Sätze"}, etwa {minutesOf(items)} Minuten</p>
          {body && <p className={styles.forecast}>Etwa {Math.round(burned(forecast(items), body).total / 10) * 10} kcal</p>}
          {topMuscles(load, 3).length > 0 && <p>Vor allem {topMuscles(load, 3).map((muscle) => muscles[muscle]).join(", ")}</p>}
        </div>
        {!body && <div className={styles.ask}><BodySheet onSave={setBody} /></div>}
        <Link className={styles.go} href={startHref(program.key, day)}>Training starten</Link>
      </section>

      <Tiles board={board} goals={goals} workouts={workouts && done} today={today} planned={days.length} chosen={chosen} list={list} from={from} />
      <Actions>
        <RunSheet usual={goals?.runMinutes ?? null} body={body} goal={goal} outbox={outbox} />
        <ButtonLink icon="chart" href={`${PATH}/fortschritt`}>Fortschritt</ButtonLink>
      </Actions>

      {warmup.length > 0 && <Section title="Aufwärmen"><Steps parts={warmup} from={from} /></Section>}
      {work.length > 0 && <Section title="Training"><Steps parts={work} from={from} numbered workouts={done} today={today} /></Section>}
      {finish.length > 0 && <Section title="Ausdauer"><Steps parts={finish} from={from} /></Section>}
      {stretch.length > 0 && <Section title="Dehnen"><Steps parts={stretch} from={from} /></Section>}

      <History outbox={outbox} workouts={workouts} />
      {habits && <TrainingHabit names={habits} goal={days.length} />}
      <Section title="So funktioniert der Plan">
        <Card><p>{program.about}</p><p className={styles.progress}>{program.progress}</p>{goal === "lose" && !program.own && <p className={styles.progress}>Kürzere Pausen und Ausdauer verbrauchen mehr Kalorien. Wie viel du abnimmst, hängt vor allem davon ab, was du isst.</p>}</Card>
      </Section>

      {week.length > 0 && <Section title="Sätze pro Woche" footnote="Im Schnitt über mehrere Wochen. Hauptmuskeln zählen einen ganzen Satz, helfende einen halben. Zählt nur, was im Plan steht, nicht was du geschafft hast.">
        <ul role="list" className={styles.week}>
          {week.sort((a, b) => b[1] - a[1]).map(([muscle, count]) => (
            <li key={muscle}>
              <span>{muscles[muscle]}</span>
              <span className={styles.count}>{number.format(count)}</span>
              <span className={styles.bar} aria-hidden="true"><span style={{ width: `${(count / most) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      </Section>}
      <Actions><ButtonLink icon="dumbbell" href={`${PATH}/uebungen`}>Alle Übungen</ButtonLink></Actions>
    </>
  );
}
