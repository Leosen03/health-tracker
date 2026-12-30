import { Loading, Page, Skeleton } from "../../../../../ui/bausteine";

export default function RecipesLoading() {
  return <Page tab="/eintragen/ernaehrung/rezepte"><Loading><Skeleton height={640} /></Loading></Page>;
}
