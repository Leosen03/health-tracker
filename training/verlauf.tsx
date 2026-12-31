"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Children, type ReactNode, useId, useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import { Actions, Button, ButtonLink, Card, List, Notice, Row, Section, Tag } from "../ui/bausteine";
import { deleteWorkout } from "./aktionen";
import type { Workout } from "./eingabe";
import { doneLoad } from "./heute";
import { MusclePicture } from "./muskelbild";
import { useNames } from "./namen";
import { Head } from "./kopf";
import { PATH, RUN, RUNS } from "./programme";
import { setText } from "./saetze";
import type { Outbox } from "./senden";
import { type Kind, isKind, repCount, setCount } from "./summen";
import styles from "./uebersicht.module.css";
import { type Fact, Facts, clock, count, dayText, kilometres, pace, spoken } from "./zahlen";

const FEW = 5;
/** So viele lädt die Datenbank auf einmal, siehe `getWorkouts`. */
const PAGE_OF_RUNS = 50;
const facts = ({ seconds, kcal, sets, distance }: Workout) => {
  const done = setCount(sets);
  return [`${Math.max(Math.round(seconds / 60), 1)} Min.`, distance !== undefined && `${kilometres(distance)} km`, distance !== undefined && `${pace(distance, seconds)} Min. je km`, kcal !== null && `${kcal} kcal`, done > 0 && count(done, "Satz", "Sätze")].filter(Boolean).join(" · ");
};

/** Ein Training mit seinen Zahlen. Es führt zu allen Sätzen, sobald es gespeichert ist. */
function Entry({ workout, waits }: { workout: Workout; waits: boolean }) {
  const id = useId();
  const [sets, reps] = [setCount(workout.sets), repCount(workout.sets)];
  const { seconds, distance } = workout;
  // Ohne eingetragene Strecke gibt es auch kein Tempo.
  const numbers: Fact[] = [
    { label: "Zeit", value: clock(seconds), said: spoken(seconds) },
    ...(distance === undefined ? [] : [{ label: "km", value: kilometres(distance) }, { label: "Min. je km", value: pace(distance, seconds), said: spoken(Math.round(seconds / (distance / 1000))) }]),
    ...(sets ? [{ label: "Sätze", value: String(sets) }] : []),
    ...(reps ? [{ label: "Wdh.", value: reps.toLocaleString("de-DE"), said: count(reps, "Wiederholung", "Wiederholungen") }] : []),
  ];
  const content = (
    <>
      <span className={styles.entryHead}>
        {workout.program !== RUN && <MusclePicture load={doneLoad([workout])} />}
        <span className={styles.text}><span className={styles.small} id={`${id}d`}>{dayText(workout, "short")}</span><span className={styles.name} id={`${id}n`}>{workout.name}</span>{waits && <Tag>Wartet</Tag>}</span>
      </span>
      <Facts facts={numbers} />
    </>
  );
  return <li>{waits ? <div className={styles.entry}>{content}</div> : <Link className={styles.entry} href={`${PATH}/verlauf/${workout.id}`} aria-labelledby={`${id}n ${id}d`}>{content}</Link>}</li>;
}

const texts = {
  workouts: { title: "Letzte Trainings", lost: "Deine gespeicherten Trainings lassen sich gerade nicht laden. Trainieren kannst du trotzdem.", empty: "Nach deinem ersten Training stehen hier Zeit, Sätze und Wiederholungen." },
  runs: { title: "Deine Läufe", lost: "Deine gespeicherten Läufe lassen sich gerade nicht laden. Eintragen kannst du trotzdem.", empty: "Trag deinen ersten Lauf ein, wenn du zurück bist. Eine Strecke brauchst du dafür nicht." },
} satisfies Record<Kind, object>;

/** Die letzten Trainings oder Läufe, auch solche, die noch auf dem Gerät warten. `children` stehen neben der Überschrift. */
export function History({ kind, outbox, workouts, before, children }: { kind: Kind; outbox: Outbox; workouts: Workout[] | null; /** Nur bei Läufen: Gezeigt werden ältere als dieser Zeitpunkt. */ before?: string; children?: ReactNode }) {
  const id = useId();
  const [all, setAll] = useState(before !== undefined);
  const { title, lost, empty } = texts[kind];
  const waiting = outbox.waiting.filter(({ workout }) => before === undefined && isKind(workout, kind));
  const known = (workouts ?? []).filter(({ id }) => !waiting.some(({ workout }) => workout.id === id));
  const rows = [...waiting, ...known.map((workout) => ({ workout, refused: undefined }))].sort((a, b) => b.workout.startedAt.localeCompare(a.workout.startedAt));
  const refused = waiting.find((item) => item.refused);
  return (
    <section className={styles.section} aria-labelledby={id}>
      <Head id={id} title={title}>{children}</Head>
      {!workouts && <Notice>{lost}</Notice>}
      {workouts && !rows.length && <Card><p>{before ? "Ältere Läufe gibt es nicht." : empty}</p></Card>}
      {rows.length > 0 && (
        <ul role="list" className={styles.entries} aria-label={title}>
          {rows.slice(0, all ? undefined : FEW).map(({ workout }) => <Entry key={workout.id} workout={workout} waits={waiting.some((item) => item.workout.id === workout.id)} />)}
        </ul>
      )}
      {refused && <><Notice tone="bad">„{refused.workout.name}“ vom {dayText(refused.workout, "short")}: {refused.refused}</Notice><Actions><Button onClick={() => outbox.drop(refused.workout.id)}>Verwerfen</Button></Actions></>}
      {!all && rows.length > FEW && <Actions><Button onClick={() => setAll(true)}>Alle anzeigen</Button></Actions>}
      {kind === "runs" && all && (before || known.length === PAGE_OF_RUNS) && (
        <Actions>
          {known.length === PAGE_OF_RUNS && <ButtonLink href={`${RUNS}?vor=${encodeURIComponent(known.at(-1)!.startedAt)}`}>Ältere Läufe</ButtonLink>}
          {before && <ButtonLink href={RUNS}>Neueste Läufe</ButtonLink>}
        </Actions>
      )}
    </section>
  );
}

/** Ein gespeichertes Training mit jedem Satz. */
export function WorkoutView({ workout, pulse, children }: { workout: Workout; /** Die Uhr schickt sonst Puls, zu diesem Training fehlt er. */ pulse?: "missing"; /** Strecke und Puls. Gibt es eins davon, steht es statt der Zusammenfassung. */ children?: ReactNode }) {
  const nameOf = useNames();
  const router = useRouter();
  const [problem, setProblem] = useState<string>();
  const [pending, start] = useTransition();
  const run = workout.program === RUN;
  const remove = () => {
    if (!window.confirm(run ? "Diesen Lauf endgültig löschen?" : "Dieses Training endgültig löschen?")) return;
    start(async () => {
      const failed = await send(() => deleteWorkout(workout.id));
      setProblem(failed);
      if (!failed) router.replace(run ? RUNS : PATH);
    });
  };
  const [now] = useState(() => Date.now());
  const isNew = now - Date.parse(workout.startedAt) < 36 * 3_600_000;
  const extra = Children.toArray(children);
  const groups = [...Map.groupBy(workout.sets, ({ exercise }) => exercise)];
  return (
    <>
      {extra.length ? extra : <Section title={dayText(workout, "short")} footnote={[workout.kcal !== null && "Kalorien geschätzt.", pulse && isNew && "Lief auf deiner Uhr ein Training mit, steht hier meist am nächsten Morgen dein Puls.", run && "Falsch eingetragen? Lösch den Lauf und trag ihn neu ein."].filter(Boolean).join(" ")}><Card><p>{facts(workout)}</p></Card></Section>}
      {!run && <Section title="Sätze">
        <List label="Sätze">
          {groups.map(([key, sets]) => <Row key={key} name={nameOf(key)} detail={sets.map((set) => `${setText(set)}${set.side ? ` ${set.side}` : ""}`).join("\n")} />)}
        </List>
      </Section>}
      {problem && !pending && <Notice tone="bad">{problem}</Notice>}
      <Actions><Button look="danger" pending={pending} onClick={remove}>{run ? "Lauf löschen" : "Training löschen"}</Button></Actions>
    </>
  );
}
