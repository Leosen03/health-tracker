import type { Metadata } from "next";
import { Suspense } from "react";
import { GarminToday } from "../../garmin/heute";
import { Home } from "../../heute/ansicht";
import { requirePerson } from "../../konto/sitzung";
import { Loading, Page, Skeleton } from "../../ui/bausteine";
import { header } from "./kopf";

export const metadata: Metadata = { title: "Heute – Health Tracker" };

export default async function TodayPage() {
  await requirePerson();
  return (
    <Page {...header()}>
      <Suspense><GarminToday /></Suspense>
      <Suspense fallback={<Loading><Skeleton height={440} /></Loading>}><Home /></Suspense>
    </Page>
  );
}
