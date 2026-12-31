import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePerson } from "../../../../../../konto/sitzung";
import { getPulse, getRoute, getWorkout } from "../../../../../../training/daten";
import { lineOf } from "../../../../../../training/linie";
import { PATH, RUN, RUNS } from "../../../../../../training/programme";
import { PulseView } from "../../../../../../training/puls-ansicht";
import { RouteView } from "../../../../../../training/strecke";
import { WorkoutView } from "../../../../../../training/verlauf";
import { kilometres } from "../../../../../../training/zahlen";
import { Notice, Page } from "../../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Training – Health Tracker" };

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePerson();
  const found = await getWorkout((await params).id);
  const back = { href: PATH, name: "Training" };
  if (!found) return <Page title="Training" back={back}><Notice tone="bad">Dieses Training lässt sich gerade nicht laden.</Notice></Page>;
  const [workout] = found;
  if (!workout) notFound();
  const isRun = workout.program === RUN;
  const [route, beat] = await Promise.all([isRun ? getRoute(workout.id) : undefined, getPulse(workout)]);
  return (
    <Page title={route ? `${kilometres(route.points.at(-1)![2])} km` : workout.name} back={isRun ? { href: RUNS, name: "Läufe" } : back}>
      <WorkoutView workout={workout} pulse={beat && !beat.pulse && beat.top > 0 ? "missing" : undefined}>
        {route && <RouteView workout={workout} line={lineOf(route.points, 313, 260, 22)} {...route} measured={!!beat?.pulse?.kcal} />}
        {beat?.pulse && <PulseView workout={workout} pulse={beat.pulse} top={beat.top} whole={!route} />}
      </WorkoutView>
    </Page>
  );
}
