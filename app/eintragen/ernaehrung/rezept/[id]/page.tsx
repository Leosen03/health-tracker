import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFoods } from "../../../../../ernaehrung/daten";
import { withPlace } from "../../../../../ernaehrung/mahlzeit";
import { checkPlace } from "../../../../../ernaehrung/protokoll-daten";
import { getRecipe } from "../../../../../ernaehrung/rezept-daten";
import { DeleteRecipe, RecipeForm } from "../../../../../ernaehrung/rezept-formular";
import { RecipePhoto } from "../../../../../ernaehrung/rezeptfoto";
import { requirePerson } from "../../../../../konto/sitzung";
import { isId } from "../../../../../tagebuch/eintrag";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Rezept ändern – Health Tracker" };

export default async function RecipePage({ params, searchParams }: PageProps<"/eintragen/ernaehrung/rezept/[id]">) {
  await requirePerson();
  const { id } = await params;
  const { tag, mahlzeit } = await searchParams;
  const place = checkPlace(tag, mahlzeit);
  if (!isId(id)) notFound();
  const [recipe, foods] = await Promise.all([getRecipe(id), getFoods()]);
  if (!recipe) notFound();
  return (
    <Page title="Rezept ändern" back={{ href: withPlace("/eintragen/ernaehrung/rezepte", place), name: "Rezepte" }} intro="Gespeicherte Zutaten bleiben, wie sie sind, auch wenn sich das Produkt ändert.">
      <RecipePhoto recipe={recipe} />
      <RecipeForm foods={foods} recipe={recipe} place={place} />
      <DeleteRecipe id={id} name={recipe.name} place={place} />
    </Page>
  );
}
