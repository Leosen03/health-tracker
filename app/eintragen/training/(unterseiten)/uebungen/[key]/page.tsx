import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePerson } from "../../../../../../konto/sitzung";
import { localDay } from "../../../../../../diagramme/zeitraum";
import { getOwnExercises, getPlans, getProgress, getTrainingGoals, getWorkouts } from "../../../../../../training/daten";
import { NAMELESS, isOwn } from "../../../../../../training/eigene";
import { ManageOwn } from "../../../../../../training/eigene-formular";
import { Body } from "../../../../../../training/figur";
import { ExerciseProgress } from "../../../../../../training/fortschritt-ansicht";
import { exerciseLoad } from "../../../../../../training/last";
import { type Muscle, muscles } from "../../../../../../training/muskeln";
import { toProgram } from "../../../../../../training/plaene";
import { PATH, dayHref, findDay, placesOf, programs } from "../../../../../../training/programme";
import styles from "../../../../../../training/training.module.css";
import { equipment, exerciseOf } from "../../../../../../training/uebungen";
import { Demo } from "../../../../../../training/vormachen";
import { Card, List, Page, Row, Section } from "../../../../../../ui/bausteine";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ von?: string | string[] }> };
const names = (list: Muscle[]) => list.map((muscle) => muscles[muscle]).join(", ");

/** Übung mit ihrem Namen. Eine eigene muss in der eigenen Liste stehen, sonst gibt es die Seite nicht. Ist die Liste gerade nicht zu laden, fehlt nur der Name. */
async function load(key: string) {
  const exercise = exerciseOf(key);
  if (!exercise || !isOwn(key)) return exercise && { exercise, own: null };
  const list = await getOwnExercises();
  const own = list?.find((one) => one.key === key) ?? null;
  return list && !own ? undefined : { exercise: { ...exercise, name: own?.name ?? NAMELESS }, own };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requirePerson();
  return { title: `${(await load((await params).key))?.exercise.name ?? "Nicht gefunden"} – Health Tracker` };
}

export default async function ExercisePage({ params, searchParams }: Props) {
  const { id } = await requirePerson();
  const found = await load((await params).key);
  if (!found) notFound();
  const { exercise, own } = found;
  const { von } = await searchParams;
  const [plans, progress, workouts, goals] = await Promise.all([getPlans(), getProgress(exercise.key), getWorkouts(), getTrainingGoals()]);
  const list = [...(plans ?? []).map(toProgram), ...programs];
  // Die Kennung eigener Pläne enthält selbst Bindestriche, der Tag steht hinter dem letzten.
  const [, plan, tag] = typeof von === "string" ? von.match(/^(.+)-(\d+)$/) ?? ["", von] : [];
  const start = findDay(plan, tag, list);
  const back = plan ? { href: dayHref(start.program.key, start.day), name: "Training" } : { href: `${PATH}/uebungen`, name: "Übungen" };
  const [easier, harder] = [exercise.easier, exercise.harder].map((key) => key && exerciseOf(key));
  const places = placesOf(exercise.key, list);
  return (
    <Page title={exercise.name} intro={equipment[exercise.equipment]} back={back}>
      {exercise.how && <div className={styles.stage}><Demo exercise={exercise} /></div>}
      {!exercise.group && <ExerciseProgress exercise={exercise.key} points={progress && (progress[0]?.points ?? [])} today={localDay(new Date(), "Europe/Berlin")} person={id} goal={goals?.goal ?? null} plans={plans ?? []} plan={start.program.key} day={start.day}
        workouts={(workouts ?? []).filter(({ sets }) => sets.some((set) => set.exercise === exercise.key))} />}
      {exercise.how && <Section title="So geht es"><Card><p>{exercise.how}</p></Card></Section>}
      <Section title="Muskeln">
        <div className={styles.stage}><div className={styles.figure}><Body load={exerciseLoad(exercise)} /></div></div>
        <div className={styles.under}>
        <List>
          <Row name="Hauptsächlich" value={names(exercise.main)} />
          {exercise.support.length > 0 && <Row name="Hilft mit" value={names(exercise.support)} />}
        </List>
        </div>
      </Section>
      {(easier || harder) && (
        <Section title="Varianten">
          <List>
            {easier && <Row name={easier.name} detail="Leichter" href={`${PATH}/uebungen/${easier.key}`} />}
            {harder && <Row name={harder.name} detail="Schwerer" href={`${PATH}/uebungen/${harder.key}`} />}
          </List>
        </Section>
      )}
      {places.length > 0 && (
        <Section title="In deinen Plänen">
          <List>{places.map(({ program, day, name }) => <Row key={program.key + day} name={name} detail={program.name} href={dayHref(program.key, day)} />)}</List>
        </Section>
      )}
      {own && <ManageOwn exercise={own.key} name={own.name} hidden={own.hidden} />}
    </Page>
  );
}
