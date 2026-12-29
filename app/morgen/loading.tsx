import { Loading, Page, Skeleton } from "../../ui/bausteine";

export default function MorningLoading() {
  return <Page title="Morgenbericht" back={{ href: "/", name: "Heute" }}><Loading><Skeleton height={640} /></Loading></Page>;
}
