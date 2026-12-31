"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { Period } from "../diagramme/zeitraum";
import { useToday } from "../gewohnheiten/haken";
import { Actions, ButtonLink, List, Loading, Notice, Row, Skeleton } from "../ui/bausteine";
import { SheetBox } from "../ui/blatt";
import { Icon } from "../ui/symbole";
import { NewPlan, SetupForm, useSetup } from "./einstellungen";
import type { Workout } from "./eingabe";
import { doneOf, hintFor, trainingToday } from "./heute";
import { Head, TotalsView } from "./kopf";
import { planLoad } from "./last";
import { MusclePicture } from "./muskelbild";
import { type Plan, toProgram } from "./plaene";
import { PATH, type Program, dayHref, daysOf, minutesOf, partsOf, programs } from "./programme";
import { useOutbox } from "./senden";
import { type Stored, type Totals, withWaiting } from "./summen";
import type { TrainingGoals } from "./tagesziele";
import styles from "./uebersicht.module.css";
import { History } from "./verlauf";
import { rotationOf, sessionOf } from "./woche";
import { type Fact, count } from "./zahlen";

const workoutFacts = ({ count: workouts, sets, reps }: Totals): Fact[] => [
  { label: workouts === 1 ? "Workout" : "Workouts", value: workouts.toLocaleString("de-DE") },
  { label: sets === 1 ? "Satz" : "Sätze", value: sets.toLocaleString("de-DE") },
  { label: "Wdh.", value: reps.toLocaleString("de-DE"), said: count(reps, "Wiederholung", "Wiederholungen") },
];

/** Summen, eigene Workouts mit dem nächsten und die letzten Trainings. Läufe haben ihren eigenen Tab. */
export function Overview({ person, today: first, period, stored, workouts, plans, goals }: {
  person: string; today: string; period: Period; stored: Stored | null; /** Die letzten, ohne Läufe. */ workouts: Workout[] | null; plans: Plan[] | null; goals: TrainingGoals | null;
}) {
  const today = useToday(first);
  const outbox = useOutbox(person, stored && [...stored.saved, ...(workouts ?? []).map(({ id }) => id)]);
  const setup = useSetup(person, goals?.goal);
  const own = (plans ?? []).map(toProgram);
  // Wie auf der Startseite gilt der neueste eigene Plan, sonst das Gym-Programm.
  const [current, ...others] = own.length ? own : programs;
  const found = trainingToday(doneOf(outbox.waiting, workouts), setup.days, current!, today);

  // Neue Trainingstage können die Zeile verschwinden lassen, deren Menü offen ist. Deshalb gibt es nur ein Blatt für alle.
  const [menu, setMenu] = useState(current!);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLDivElement>(null);
  const id = useId();
  const open = (program: Program, button: HTMLButtonElement) => {
    setMenu(program);
    opener.current = button;
    dialog.current!.showModal();
  };
  const back = () => (opener.current?.isConnected ? opener.current : title.current?.querySelector("button"))?.focus();

  const rows = (program: Program, hints = false) => (
    <ul role="list" className={styles.workouts} aria-label={program.name}>
      {rotationOf(setup.days, program).map((day) => (
        <WorkoutRow key={day} program={program} day={day} setup={setup} hint={hints ? hintFor(found, day) : undefined} onMenu={(button) => open(program, button)} />
      ))}
    </ul>
  );
  return (
    <>
      <TotalsView period={period} today={today} totals={stored && withWaiting(stored, outbox.waiting, period, "workouts")} facts={workoutFacts} />

      <div className={styles.load}><List><Row name="Belastung" detail="Deine Trainingszeit neben der Erholung" badge={{ icon: "pulse", color: "var(--accent)" }} href={`${PATH}/belastung`} /></List></div>

      <section className={styles.section} aria-labelledby={`${id}w`}>
        <div ref={title}><Head id={`${id}w`} title="Deine Workouts"><NewPlan label="Erstellen" /></Head></div>
        {!plans && <Notice>Deine eigenen Pläne lassen sich gerade nicht laden. Die fertigen Programme gehen trotzdem.</Notice>}
        {/* Welche Tage gewählt sind, weiß nur das Gerät. Vorher stünden kurz die falschen da. */}
        {setup.ready ? <><p className={styles.plan}>{current!.name}</p>{rows(current!, plans !== null)}</> : <Loading><Skeleton height={360} /></Loading>}
      </section>
      {setup.ready && others.map((program) => <section key={program.key} className={styles.section} aria-labelledby={`${id}${program.key}`}><Head id={`${id}${program.key}`} title={program.name} />{rows(program)}</section>)}
      {setup.ready && own.length > 0 && (
        <details className={styles.ready}>
          <summary><Icon name="next" />Fertige Programme</summary>
          {programs.map((program) => <div key={program.key}><h3>{program.name}</h3>{rows(program)}</div>)}
        </details>
      )}
      <SheetBox ref={dialog} title={menu.name} onClose={back}>
        <SetupForm {...setup} own={menu.own && { name: menu.name, count: menu.days.length }} />
        {menu.own && <Actions><ButtonLink icon="pen" href={`${PATH}/plan/${menu.key}`}>Plan bearbeiten</ButtonLink><ButtonLink look="plain" icon="circles" href={`/wir/plaene/neu?was=${menu.key}`}>Mit Gruppe teilen</ButtonLink></Actions>}
      </SheetBox>

      <History kind="workouts" outbox={outbox} workouts={workouts} />
    </>
  );
}

function WorkoutRow({ program, day, setup: { goal, minutes }, hint, onMenu }: { program: Program; day: number; setup: ReturnType<typeof useSetup>; hint?: string; onMenu: (button: HTMLButtonElement) => void }) {
  const items = sessionOf(program, day, goal, minutes);
  const { name } = daysOf(program)[day]!;
  return (
    <li>
      <Link href={dayHref(program.key, day)}>
        <MusclePicture load={planLoad(items)} />
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          <span className={styles.small}>{count(partsOf(items).work.length, "Übung", "Übungen")}, etwa {minutesOf(items)}&nbsp;Min.</span>
          {hint && <span className={styles.hint}>{hint}</span>}
        </span>
      </Link>
      <button type="button" className={styles.dots} aria-haspopup="dialog" aria-label={`Plan anpassen, ${name}`} onClick={(event) => onMenu(event.currentTarget)}><Icon name="dots" /></button>
    </li>
  );
}
