import type { Metadata } from "next";
import { requirePerson } from "../../../../../konto/sitzung";
import { WithOwnExercises } from "../../../../../training/mit-namen";
import { ExerciseList } from "../../../../../training/uebungsliste";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Übungen – Health Tracker" };

export default async function ExercisesPage() {
  await requirePerson();
  return <Page tab="/eintragen/training/uebungen"><WithOwnExercises><ExerciseList /></WithOwnExercises></Page>;
}
