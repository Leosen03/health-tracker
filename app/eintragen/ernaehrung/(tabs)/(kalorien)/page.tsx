import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { getFoods } from "../../../../../ernaehrung/daten";
import { weekOf } from "../../../../../ernaehrung/kalorientracker";
import { checkPlace, getBurned, getEaten, getGoals, getLatestWeights, getLog, getRecent, getRecentRecipes } from "../../../../../ernaehrung/protokoll-daten";
import { getRecipes } from "../../../../../ernaehrung/rezept-daten";
import { DayView } from "../../../../../ernaehrung/tag";
import { shiftDay } from "../../../../../heute/rechnen";
import { requirePerson } from "../../../../../konto/sitzung";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Kalorientracker – Health Tracker" };

export default async function NutritionPage({ searchParams }: PageProps<"/eintragen/ernaehrung">) {
  const { id } = await requirePerson();
  // Heute in Berlin, bis der Browser übernimmt. Morgen ist anderswo schon heute, mehr nicht.
  const first = localDay(new Date(), "Europe/Berlin");
  const query = await searchParams;
  const { tag, meal } = checkPlace(query.tag, query.mahlzeit);
  const day = tag ?? first;
  const [entries, eaten, goals, weights, burned, foods, recent, recipes, recentRecipes] = await Promise.all([
    // Im Browser kann es schon morgen oder noch gestern sein, und damit eine andere Woche.
    getLog(day), getEaten(weekOf(shiftDay(day, -1))[0]!, weekOf(shiftDay(day, 1))[6]!), getGoals(), getLatestWeights(id, day), getBurned(day), getFoods(), getRecent(), getRecipes(), getRecentRecipes(),
  ]);
  return (
    <Page tab="/eintragen/ernaehrung">
      <DayView entries={entries} eaten={eaten} goals={goals} weights={weights} burned={burned} choices={{ recent, foods, recipes, recentRecipes }} tag={tag} meal={meal} first={first} />
    </Page>
  );
}
