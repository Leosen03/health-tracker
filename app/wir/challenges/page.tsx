import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { Past, Running } from "../../../challenges/ansicht";
import { isOver } from "../../../challenges/challenge";
import { getChallenges } from "../../../challenges/daten";
import { localDay } from "../../../diagramme/zeitraum";
import { RefreshWhenRemembered } from "../../../freigaben/auffrischen";
import { RefreshOnReturn } from "../../../heute/aktualisieren";
import { TIME_ZONE } from "../../../herz/uebersicht";
import { requirePerson } from "../../../konto/sitzung";
import { Actions, ButtonLink, Empty, Page, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Challenges – Health Tracker" };

export default async function ChallengesPage() {
  await requirePerson();
  const found = await getChallenges();
  const today = localDay(new Date(), TIME_ZONE);
  const challenges = found === "unreachable" ? [] : found;
  const running = challenges.filter((challenge) => !isOver(challenge, today));
  const past = challenges.filter((challenge) => isOver(challenge, today));
  return (
    <Page title="Challenges" back={{ href: "/wir", name: "Wir" }} intro="Gegeneinander oder zusammen auf den Gipfel, mit den Werten, die eure Gruppe teilt.">
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      {found === "unreachable" ? <Section title="Laufend"><Empty icon="trophy" title="Die Challenges sind gerade nicht erreichbar">Versuch es später noch einmal.</Empty></Section> : (
        <>
          <Section title="Laufend">
            {running.length > 0 ? <Running challenges={running} today={today} /> : <Empty icon="trophy" title="Gerade läuft keine Challenge">Starte eine, dann kann deine Gruppe mitmachen.</Empty>}
            <Actions><ButtonLink look="primary" icon="more" href="/wir/challenges/neu">Challenge starten</ButtonLink></Actions>
          </Section>
          {past.length > 0 && <Section title="Beendet"><Past challenges={past} today={today} /></Section>}
        </>
      )}
    </Page>
  );
}
