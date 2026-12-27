import type { Metadata } from "next";
import { Suspense } from "react";
import { RefreshOnReturn } from "../heute/aktualisieren";
import { Home } from "../heute/ansicht";
import { requirePerson } from "../konto/sitzung";
import { ButtonLink, Loading, Page, Skeleton } from "../ui/bausteine";

export const metadata: Metadata = { title: "Heute – Health Tracker" };

const day = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" });

export default async function TodayPage() {
  await requirePerson();
  return (
    <Page title="Heute" eyebrow={day.format(new Date())} action={<ButtonLink look="plain" href="/anpassen">Anpassen</ButtonLink>}>
      <RefreshOnReturn />
      <Suspense fallback={<Loading><Skeleton height={440} /></Loading>}><Home /></Suspense>
    </Page>
  );
}
