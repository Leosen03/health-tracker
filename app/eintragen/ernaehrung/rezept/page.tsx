import type { Metadata } from "next";
import { getFoods } from "../../../../ernaehrung/daten";
import { withPlace } from "../../../../ernaehrung/mahlzeit";
import { checkPlace } from "../../../../ernaehrung/protokoll-daten";
import { RecipeForm } from "../../../../ernaehrung/rezept-formular";
import { requirePerson } from "../../../../konto/sitzung";
import { Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Rezept anlegen – Health Tracker" };

export default async function NewRecipePage({ searchParams }: PageProps<"/eintragen/ernaehrung/rezept">) {
  await requirePerson();
  const { tag, mahlzeit } = await searchParams;
  const place = checkPlace(tag, mahlzeit);
  return (
    <Page title="Rezept anlegen" back={{ href: withPlace("/eintragen/ernaehrung/rezepte", place), name: "Rezepte" }} intro="Aus deinen eigenen Produkten. Ein Rezept mit einer Portion ist eine Vorlage, etwa fürs Frühstück.">
      <RecipeForm foods={await getFoods()} place={place} />
    </Page>
  );
}
