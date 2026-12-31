import type { ReactNode } from "react";
import { Page, Section } from "../../../ui/bausteine";
import { ModuleRows } from "../../../ui/modul";
import { date } from "../../(start)/kopf";

/** Enthält nichts Persönliches und steht deshalb schon vollständig im Platzhalter. */
export const TrendsView = ({ children }: { children?: ReactNode }) => (
  <Page tab="/trends" eyebrow={date()} intro="Wie sich deine Werte über Wochen und Jahre entwickeln.">
    {children}
    <Section title="Körper"><ModuleRows at="/trends" slugs={["tag", "schlaf", "herz", "gewicht"]} /></Section>
    <Section title="Rückblick"><ModuleRows at="/trends" slugs={["archiv", "jahresrueckblick"]} /></Section>
  </Page>
);
