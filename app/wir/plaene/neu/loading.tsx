import { Loading, Page, Skeleton } from "../../../../ui/bausteine";

export default function ShareLoading() {
  return <Page title="Etwas teilen" back={{ href: "/wir/plaene", name: "Pläne und Rezepte" }}><Loading><Skeleton height={440} /></Loading></Page>;
}
