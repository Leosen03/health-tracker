import type { Metadata } from "next";
import { ShoppingList } from "../../../../ernaehrung/einkauf";
import { withPlace } from "../../../../ernaehrung/mahlzeit";
import { checkPlace } from "../../../../ernaehrung/protokoll-daten";
import { getShopping } from "../../../../ernaehrung/rezept-daten";
import { requirePerson } from "../../../../konto/sitzung";
import { Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Einkaufsliste – Health Tracker" };

export default async function ShoppingPage({ searchParams }: PageProps<"/eintragen/ernaehrung/einkauf">) {
  await requirePerson();
  const { tag, mahlzeit } = await searchParams;
  const place = checkPlace(tag, mahlzeit);
  return (
    <Page title="Einkaufsliste" back={{ href: withPlace("/eintragen/ernaehrung/rezepte", place), name: "Rezepte" }}>
      <ShoppingList items={await getShopping()} />
    </Page>
  );
}
