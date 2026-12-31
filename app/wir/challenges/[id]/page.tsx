import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { Standings } from "../../../../challenges/ansicht";
import { Hero } from "../../../../challenges/bild";
import { isOver, metricNames, timing, titleOf } from "../../../../challenges/challenge";
import styles from "../../../../challenges/challenges.module.css";
import { getChallenges } from "../../../../challenges/daten";
import { Participation } from "../../../../challenges/teilnahme";
import { localDay } from "../../../../diagramme/zeitraum";
import { RefreshWhenRemembered } from "../../../../freigaben/auffrischen";
import { RefreshOnReturn } from "../../../../heute/aktualisieren";
import { TIME_ZONE } from "../../../../herz/uebersicht";
import { requirePerson } from "../../../../konto/sitzung";
import { ButtonLink, Empty, Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Challenge – Health Tracker" };

const back = { href: "/wir/challenges", name: "Challenges" };

export default async function ChallengePage({ params }: PageProps<"/wir/challenges/[id]">) {
  await requirePerson();
  const [{ id }, found] = await Promise.all([params, getChallenges()]);
  if (found === "unreachable") return <Page title="Challenge" back={back}><RefreshOnReturn /><Empty icon="trophy" title="Die Challenge ist gerade nicht erreichbar">Versuch es später noch einmal.</Empty></Page>;
  const challenge = found.find((one) => one.id === id);
  // Ob es sie in einer anderen Gruppe gibt, geht Außenstehende nichts an.
  if (!challenge) return <Page title="Challenge" back={back}><RefreshOnReturn /><Empty icon="trophy" title="Diese Challenge gibt es hier nicht" action={<ButtonLink href="/wir/challenges">Zu den Challenges</ButtonLink>}>Vielleicht wurde sie gelöscht, oder du bist nicht mehr in der Gruppe.</Empty></Page>;
  const today = localDay(new Date(), TIME_ZONE);
  const title = titleOf(challenge);
  return (
    <Page title={title} back={back} intro={`${challenge.group_name} · ${metricNames[challenge.metric]} · ${timing(challenge, today)}`}>
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      <div className={styles.first}><Hero challenge={challenge} today={today} /></div>
      <Standings challenge={challenge} today={today} />
      <Participation id={id} title={title} metric={challenge.metric} group={challenge.group} joined={challenge.joined} mayDelete={challenge.may_delete} over={isOver(challenge, today)} />
    </Page>
  );
}
