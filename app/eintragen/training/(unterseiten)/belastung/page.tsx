import type { Metadata } from "next";
import { localDay } from "../../../../../diagramme/zeitraum";
import { requirePerson } from "../../../../../konto/sitzung";
import { LoadView } from "../../../../../training/belastung-ansicht";
import { getLoad } from "../../../../../training/daten";
import { PATH } from "../../../../../training/programme";
import { Page } from "../../../../../ui/bausteine";

export const metadata: Metadata = { title: "Belastung – Health Tracker" };

export default async function LoadPage() {
  await requirePerson();
  return <Page title="Belastung" back={{ href: PATH, name: "Training" }}><LoadView weeks={await getLoad(localDay(new Date(), "Europe/Berlin"))} /></Page>;
}
