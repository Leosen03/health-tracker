import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePerson } from "../../../../../../konto/sitzung";
import { PlanForm } from "../../../../../../training/baukasten";
import { getPlans } from "../../../../../../training/daten";
import { PATH, planHref } from "../../../../../../training/programme";
import { Notice, Page } from "../../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Eigener Plan – Health Tracker" };
type Props = { params: Promise<{ id: string }> };

/** „neu“ oder die Kennung eines eigenen Plans. Fremde Pläne findet die Abfrage nicht. */
export default async function PlanPage({ params }: Props) {
  const { id: person } = await requirePerson();
  const { id } = await params;
  const plans = id === "neu" ? [] : await getPlans();
  const plan = plans?.find((one) => one.id === id) ?? null;
  if (plans && !plan && id !== "neu") notFound();
  return (
    <Page title={id === "neu" ? "Neuer Plan" : "Plan bearbeiten"} back={plan ? { href: planHref(id), name: "Workout" } : { href: PATH, name: "Training" }}>
      {plans ? <PlanForm key={id} person={person} plan={plan} /> : <Notice tone="bad">Dieser Plan lässt sich gerade nicht laden. Versuch es später noch einmal.</Notice>}
    </Page>
  );
}
