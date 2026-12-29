import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function FriendsLoading() {
  return <Page title="Freunde" back={{ href: "/wir", name: "Wir" }}><Loading><Skeleton height={440} /></Loading></Page>;
}
