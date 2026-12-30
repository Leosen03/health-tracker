import type { ReactNode } from "react";
import { requirePerson } from "../../../../konto/sitzung";
import { WithOwnExercises } from "../../../../training/mit-namen";

export default async function TrainingLayout({ children }: { children: ReactNode }) {
  await requirePerson();
  return <WithOwnExercises>{children}</WithOwnExercises>;
}
