import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function HabitsLoading() {
  return <Page title="Gewohnheiten" back={{ href: "/eintragen", name: "Eintragen" }}><Loading><Skeleton height={640} /></Loading></Page>;
}
