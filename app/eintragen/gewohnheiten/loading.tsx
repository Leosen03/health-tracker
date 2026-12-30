import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function HabitsLoading() {
  return <Page tab="/eintragen/gewohnheiten"><Loading><Skeleton height={640} /></Loading></Page>;
}
