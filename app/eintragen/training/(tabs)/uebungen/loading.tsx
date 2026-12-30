import { Loading, Page, Skeleton } from "../../../../../ui/bausteine";

export default function ExercisesLoading() {
  return <Page tab="/eintragen/training/uebungen"><Loading><Skeleton height={640} /></Loading></Page>;
}
