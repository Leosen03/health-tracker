import type { ReactNode } from "react";
import { requirePerson } from "../../../konto/sitzung";
import { getOwnExercises } from "../../../training/daten";
import { OwnExercises } from "../../../training/namen";

/** Lassen sich die eigenen Übungen nicht laden, heißen sie überall „Eigene Übung“. Der Rest geht weiter. */
export default async function TrainingLayout({ children }: { children: ReactNode }) {
  await requirePerson();
  return <OwnExercises list={(await getOwnExercises()) ?? []}>{children}</OwnExercises>;
}
