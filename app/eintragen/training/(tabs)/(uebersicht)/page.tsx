import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { requirePerson } from "../../../../../konto/sitzung";
import { getPlans, getTotals, getTrainingGoals, getWorkouts } from "../../../../../training/daten";
import { parseSpan } from "../../../../../training/summen";
import { Overview } from "../../../../../training/uebersicht";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Training – Health Tracker" };

export default async function TrainingPage({ searchParams }: PageProps<"/eintragen/training">) {
  const { id } = await requirePerson();
  const today = localDay(new Date(), "Europe/Berlin");
  const period = parseSpan(await searchParams, today);
  const [totals, workouts, plans, goals] = await Promise.all([getTotals(period, "workouts"), getWorkouts("workouts"), getPlans(), getTrainingGoals()]);
  return <Page tab="/eintragen/training"><Overview person={id} today={today} period={period} stored={totals} workouts={workouts} plans={plans} goals={goals} /></Page>;
}
