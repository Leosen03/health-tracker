import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function HeartLoading() {
  return <Page title="Herz und Körper" back={{ href: "/trends", name: "Trends" }}><Loading><Skeleton height={690} /></Loading></Page>;
}
