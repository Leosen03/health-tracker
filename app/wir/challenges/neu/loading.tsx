import { Loading, Page, Skeleton } from "../../../../ui/bausteine";

export default function NewChallengeLoading() {
  return <Page title="Neue Challenge" back={{ href: "/wir/challenges", name: "Challenges" }}><Loading><Skeleton height={440} /></Loading></Page>;
}
