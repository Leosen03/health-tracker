import type { Metadata } from "next";
import { localDay } from "../../../../diagramme/zeitraum";
import { getFoods } from "../../../../ernaehrung/daten";
import { weekOf } from "../../../../ernaehrung/kalorientracker";
import { getBurned, getEaten, getGoals, getLatestWeights, getLog, getRecent, isDay } from "../../../../ernaehrung/protokoll-daten";
import { getRecipes } from "../../../../ernaehrung/rezept-daten";
import { Recipes } from "../../../../ernaehrung/rezepte";
import { DayView } from "../../../../ernaehrung/tag";
import { shiftDay } from "../../../../heute/rechnen";
import { requirePerson } from "../../../../konto/sitzung";
import { Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Ernährung – Health Tracker" };

export default async function NutritionPage({ searchParams }: PageProps<"/eintragen/ernaehrung">) {
  const { id } = await requirePerson();
  // Heute in Berlin, bis der Browser übernimmt. Morgen ist anderswo schon heute, mehr nicht.
  const first = localDay(new Date(), "Europe/Berlin");
  const wanted = (await searchParams).tag;
  const tag = isDay(wanted) && wanted <= shiftDay(first, 1) && wanted >= "2000-01-02" ? wanted : undefined;
  const day = tag ?? first;
  const [entries, eaten, goals, weights, burned, foods, recent, recipes] = await Promise.all([
    // Im Browser kann es schon morgen oder noch gestern sein, und damit eine andere Woche.
    getLog(day), getEaten(weekOf(shiftDay(day, -1))[0]!, weekOf(shiftDay(day, 1))[6]!), getGoals(), getLatestWeights(id, day), getBurned(day), getFoods(), getRecent(), getRecipes(),
  ]);
  return (
    <Page tab="/eintragen/ernaehrung">
      <DayView entries={entries} eaten={eaten} goals={goals} weights={weights} burned={burned} recent={recent} foods={foods} tag={tag} first={first} />
      <Recipes recipes={recipes} tag={tag} first={first} />
    </Page>
  );
}
