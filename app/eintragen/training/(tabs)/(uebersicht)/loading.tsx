import { Loading, Page, Skeleton } from "../../../../../ui/bausteine";

export default function TrainingLoading() {
  return <Page tab="/eintragen/training"><Loading><Skeleton height={640} /></Loading></Page>;
}
