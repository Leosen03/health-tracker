import { Loading, Page, Skeleton } from "../../../../ui/bausteine";

export default function NutritionLoading() {
  return <Page title="Ernährung" back={{ href: "/eintragen", name: "Eintragen" }}><Loading><Skeleton height={640} /></Loading></Page>;
}
