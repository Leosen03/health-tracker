import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function SleepLoading() {
  return <Page title="Schlaf" back={{ href: "/trends", name: "Trends" }}><Loading><Skeleton height={690} /></Loading></Page>;
}
