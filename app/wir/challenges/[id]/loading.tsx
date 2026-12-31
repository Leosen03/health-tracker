import { Loading, Page, Skeleton } from "../../../../ui/bausteine";

export default function ChallengeLoading() {
  return <Page title="Challenge" back={{ href: "/wir/challenges", name: "Challenges" }}><Loading><Skeleton height={440} /></Loading></Page>;
}
