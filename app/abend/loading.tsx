import { Loading, Page, Skeleton } from "../../ui/bausteine";

export default function EveningLoading() {
  return <Page title="Rückblick" back={{ href: "/", name: "Heute" }}><Loading><Skeleton height={640} /></Loading></Page>;
}
