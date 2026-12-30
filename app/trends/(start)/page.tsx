import type { Metadata } from "next";
import { requirePerson } from "../../../konto/sitzung";
import { TrendsView } from "./ansicht";

export const metadata: Metadata = { title: "Trends – Health Tracker" };

export default async function TrendsPage() {
  await requirePerson();
  return <TrendsView />;
}
