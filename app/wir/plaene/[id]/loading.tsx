import { Loading, Page, Skeleton } from "../../../../ui/bausteine";

export default function SharedItemLoading() {
  return <Page title="Geteilt" back={{ href: "/wir/plaene", name: "Pläne und Rezepte" }}><Loading><Skeleton height={330} /></Loading></Page>;
}
