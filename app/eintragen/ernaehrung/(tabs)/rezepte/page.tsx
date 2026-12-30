import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { isMeal } from "../../../../../ernaehrung/mahlzeit";
import { wantedDay } from "../../../../../ernaehrung/protokoll-daten";
import { getRecipes } from "../../../../../ernaehrung/rezept-daten";
import { Recipes } from "../../../../../ernaehrung/rezepte";
import { requirePerson } from "../../../../../konto/sitzung";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Rezepte – Health Tracker" };

export default async function RecipesPage({ searchParams }: PageProps<"/eintragen/ernaehrung/rezepte">) {
  await requirePerson();
  const first = localDay(new Date(), "Europe/Berlin");
  // Beides steht nur in der Adresse, wenn man über das Plus einer Mahlzeit kommt.
  const { tag, mahlzeit } = await searchParams;
  return (
    <Page tab="/eintragen/ernaehrung/rezepte">
      <Recipes recipes={await getRecipes()} tag={wantedDay(tag, first)} meal={isMeal(mahlzeit) ? mahlzeit : undefined} first={first} />
    </Page>
  );
}
