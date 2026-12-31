import { Loading, Page, Skeleton } from "../../../../../ui/bausteine";

export default function RunsLoading() {
  return <Page tab="/eintragen/training/laeufe"><Loading><Skeleton height={640} /></Loading></Page>;
}
