import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { getHabits } from "../../../../../gewohnheiten/daten";
import { TRAINING } from "../../../../../gewohnheiten/eingabe";
import { requirePerson } from "../../../../../konto/sitzung";
import { getBody, getOwnExercises, getPlans, getTrainingGoals, getWorkouts } from "../../../../../training/daten";
import { WithOwnExercises } from "../../../../../training/mit-namen";
import { ProgramView } from "../../../../../training/programm";
import { PATH } from "../../../../../training/programme";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Workout – Health Tracker" };

export default async function WorkoutPage() {
  const { id } = await requirePerson();
  // Die eigenen Übungen braucht erst `WithOwnExercises`. Hier laden sie schon gleichzeitig mit dem Rest.
  // Die Pläne sollen auch bei einer Störung da sein, deshalb fällt dann nur der Teil zur Gewohnheit weg.
  const [body, workouts, habits, plans, goals] = await Promise.all([getBody(id), getWorkouts(), getHabits().catch(() => null), getPlans(), getTrainingGoals(), getOwnExercises()]);
  const names = habits?.filter(({ symbol, archived }) => symbol === TRAINING && !archived).map(({ name }) => name) ?? null;
  return <Page title="Workout" back={{ href: PATH, name: "Training" }}><WithOwnExercises><ProgramView person={id} today={localDay(new Date(), "Europe/Berlin")} tab={body} workouts={workouts} habits={names} plans={plans} goals={goals} /></WithOwnExercises></Page>;
}
