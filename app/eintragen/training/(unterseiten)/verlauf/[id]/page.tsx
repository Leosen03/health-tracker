import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePerson } from "../../../../../../konto/sitzung";
import { getWorkout } from "../../../../../../training/daten";
import { PATH, RUN, RUNS } from "../../../../../../training/programme";
import { WorkoutView } from "../../../../../../training/verlauf";
import { Notice, Page } from "../../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Training – Health Tracker" };

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePerson();
  const found = await getWorkout((await params).id);
  const back = { href: PATH, name: "Training" };
  if (!found) return <Page title="Training" back={back}><Notice tone="bad">Dieses Training lässt sich gerade nicht laden.</Notice></Page>;
  const [workout] = found;
  if (!workout) notFound();
  return <Page title={workout.name} back={workout.program === RUN ? { href: RUNS, name: "Läufe" } : back}><WorkoutView workout={workout} /></Page>;
}
