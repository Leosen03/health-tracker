import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function UsLoading() {
  return <Page tab="/wir"><Loading><Skeleton height={440} /></Loading></Page>;
}
