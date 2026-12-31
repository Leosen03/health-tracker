import type { Metadata } from "next";
import { Suspense } from "react";
import { localDay } from "../../../diagramme/zeitraum";
import { DayView, TIME_ZONE } from "../../../heute/tag-ansicht";
import { requirePerson } from "../../../konto/sitzung";
import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Dein Tag – Health Tracker" };

export default async function DayPage({ searchParams }: PageProps<"/trends/tag">) {
  await requirePerson();
  const { tag } = await searchParams;
  return (
    <Page title="Dein Tag" back={{ href: "/trends", name: "Trends" }}>
      <Suspense fallback={<Loading><Skeleton height={620} /></Loading>}><DayView wanted={tag} today={localDay(new Date(), TIME_ZONE)} /></Suspense>
    </Page>
  );
}
