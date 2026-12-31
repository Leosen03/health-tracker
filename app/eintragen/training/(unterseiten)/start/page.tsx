import type { Metadata } from "next";
import { requirePerson } from "../../../../../konto/sitzung";
import { getBody, getPlans, getRecords, getTrainingGoals, getWorkouts } from "../../../../../training/daten";
import { LiveTraining } from "../../../../../training/live";
import { toProgram } from "../../../../../training/plaene";
import { dayHref, findDay, programs } from "../../../../../training/programme";
import { bestsOf } from "../../../../../training/rekorde";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Training läuft – Health Tracker" };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function StartPage({ searchParams }: Props) {
  const { id } = await requirePerson();
  const [query, body, workouts, plans, goals, records] = await Promise.all([searchParams, getBody(id), getWorkouts(), getPlans(), getTrainingGoals(), getRecords()]);
  const [plan, tag] = [query.plan, query.tag].map((value) => (typeof value === "string" ? value : undefined));
  const { program, day } = findDay(plan, tag, [...(plans ?? []).map(toProgram), ...programs]);
  return <Page title="Los geht’s" back={{ href: dayHref(program.key, day), name: "Workout" }}><LiveTraining person={id} tab={body} workouts={workouts} bests={records && bestsOf(records)} plans={plans} wanted={goals?.goal ?? null} plan={plan} tag={tag} /></Page>;
}
