import { Loading, Page, Skeleton } from "../../../../../ui/bausteine";

export default function NutritionLoading() {
  return <Page tab="/eintragen/ernaehrung"><Loading><Skeleton height={640} /></Loading></Page>;
}
