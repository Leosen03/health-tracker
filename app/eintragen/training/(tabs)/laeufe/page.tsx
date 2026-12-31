import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { requirePerson } from "../../../../../konto/sitzung";
import { getBody, getRoutes, getTotals, getTrainingGoals, getWorkouts } from "../../../../../training/daten";
import { Runs } from "../../../../../training/laeufe";
import { parseSpan } from "../../../../../training/summen";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Läufe – Health Tracker" };

export default async function RunsPage({ searchParams }: PageProps<"/eintragen/training/laeufe">) {
  const { id } = await requirePerson();
  const today = localDay(new Date(), "Europe/Berlin");
  const params = await searchParams;
  const period = parseSpan(params, today);
  const before = typeof params.vor === "string" && !Number.isNaN(Date.parse(params.vor)) ? params.vor : undefined;
  const [totals, runs, body, goals] = await Promise.all([getTotals(period, "runs"), getWorkouts("runs", before), getBody(id), getTrainingGoals()]);
  return <Page tab="/eintragen/training/laeufe"><Runs person={id} today={today} period={period} stored={totals} runs={runs} before={before} routes={await getRoutes(runs)} tab={body} goals={goals} /></Page>;
}
