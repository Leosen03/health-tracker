import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { requirePerson } from "../../../../../konto/sitzung";
import { getProgress } from "../../../../../training/daten";
import { ProgressView } from "../../../../../training/fortschritt-ansicht";
import { PATH } from "../../../../../training/programme";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Fortschritt – Health Tracker" };

export default async function ProgressPage() {
  await requirePerson();
  return <Page title="Fortschritt" back={{ href: `${PATH}/uebungen`, name: "Übungen" }}><ProgressView progress={await getProgress()} today={localDay(new Date(), "Europe/Berlin")} /></Page>;
}
