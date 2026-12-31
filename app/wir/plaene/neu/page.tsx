import type { Metadata } from "next";
import { getRecipes } from "../../../../ernaehrung/rezept-daten";
import { getCircle } from "../../../../freunde/daten";
import { requirePerson } from "../../../../konto/sitzung";
import { ShareForm } from "../../../../teilen/formular";
import { type Choice, planLook, recipeLook } from "../../../../teilen/geteilt";
import { getPlans } from "../../../../training/daten";
import { ButtonLink, Empty, Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Etwas teilen – Health Tracker" };

export default async function SharePage({ searchParams }: PageProps<"/wir/plaene/neu">) {
  await requirePerson();
  const [{ gruppe, was }, { groups, profile }, plans, recipes] = await Promise.all([searchParams, getCircle(), getPlans(), getRecipes()]);
  if (!plans) throw new Error("Trainingspläne nicht lesbar"); // Sonst sähe es so aus, als gäbe es keine.
  const choices: Choice[] = [
    ...plans.map(({ id, name, days }) => ({ id, kind: "plan" as const, ...planLook(name, days) })),
    // Ohne Zutaten gibt es nichts zu teilen.
    ...recipes.filter(({ ingredients }) => ingredients.length > 0).map((recipe) => ({ id: recipe.id, kind: "recipe" as const, ...recipeLook(recipe) })),
  ];
  // Wer vom Plan oder Rezept kommt, hat schon gewählt. Es steht dann vorn.
  choices.sort((a, b) => Number(b.id === was) - Number(a.id === was));
  const chosen = groups.find(({ id }) => id === gruppe) ?? groups[0];
  return (
    <Page title="Etwas teilen" back={{ href: "/wir/plaene", name: "Pläne und Rezepte" }}>
      {!chosen ? <Empty icon="circles" title="Zuerst eine Gruppe" action={<ButtonLink href="/wir/gruppe/neu">Gruppe erstellen</ButtonLink>}>Pläne und Rezepte teilst du in einer Gruppe, mit bis zu vier Personen.</Empty>
        : choices.length === 0 ? <Empty icon="copy" title="Noch nichts zum Teilen" action={<><ButtonLink href="/eintragen/training/plan/neu">Plan anlegen</ButtonLink><ButtonLink href="/eintragen/ernaehrung/rezept">Rezept anlegen</ButtonLink></>}>Leg zuerst einen eigenen Trainingsplan oder ein Rezept an.</Empty>
        : <ShareForm choices={choices} chosen={chosen.id} groups={groups.map(({ id, name, members }) => ({ id, name, others: members.filter((one) => one.id !== profile?.id).map(({ id, username, picture }) => ({ id, username, picture })) }))} />}
    </Page>
  );
}
