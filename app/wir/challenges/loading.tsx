import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function ChallengesLoading() {
  return <Page title="Challenges" back={{ href: "/wir", name: "Wir" }}><Loading><Skeleton height={440} /></Loading></Page>;
}
