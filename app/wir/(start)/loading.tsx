import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function UsLoading() {
  return <Page title="Wir"><Loading><Skeleton height={440} /></Loading></Page>;
}
