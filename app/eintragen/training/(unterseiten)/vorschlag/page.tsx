import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { requirePerson } from "../../../../../konto/sitzung";
import { getBody, getFoodGoals, getSteps, getTrainingGoals } from "../../../../../training/daten";
import { PATH } from "../../../../../training/programme";
import { averageSteps } from "../../../../../training/tagesziele";
import { SuggestForm } from "../../../../../training/vorschlagen";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Plan vorschlagen – Health Tracker" };

export default async function SuggestPage() {
  const { id } = await requirePerson();
  const [body, goals, foodGoals, steps] = await Promise.all([getBody(id), getTrainingGoals(), getFoodGoals(), getSteps()]);
  return (
    <Page title="Dein Vorschlag" intro="Ein paar Angaben, und die App stellt Plan, Kalorien, Schritte und Läufe zusammen." back={{ href: PATH, name: "Training" }}>
      <SuggestForm person={id} tab={body} stored={goals} food={foodGoals} average={averageSteps(steps ?? [], localDay(new Date(), "Europe/Berlin"))} />
    </Page>
  );
}
