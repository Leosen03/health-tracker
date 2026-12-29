import { Loading, Page, Skeleton } from "../../ui/bausteine";
import { header } from "./kopf";

export default function TodayLoading() {
  return <Page {...header()}><Loading><Skeleton height={440} /></Loading></Page>;
}
