import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function DayLoading() {
  return <Page title="Dein Tag" back={{ href: "/trends", name: "Trends" }}><Loading><Skeleton height={620} /></Loading></Page>;
}
