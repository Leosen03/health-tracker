import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function SharedLoading() {
  return <Page title="Pläne und Rezepte" back={{ href: "/wir", name: "Wir" }}><Loading><Skeleton height={440} /></Loading></Page>;
}
