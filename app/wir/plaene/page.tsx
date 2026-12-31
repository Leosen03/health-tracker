import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { RefreshWhenRemembered } from "../../../freigaben/auffrischen";
import { RefreshOnReturn } from "../../../heute/aktualisieren";
import { requirePerson } from "../../../konto/sitzung";
import { getShared } from "../../../teilen/daten";
import { coversOf } from "../../../teilen/geteilt";
import { Gallery } from "../../../teilen/karten";
import styles from "../../../teilen/teilen.module.css";
import { Actions, ButtonLink, Empty, Page } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Pläne und Rezepte – Health Tracker" };

export default async function SharedPage({ searchParams }: PageProps<"/wir/plaene">) {
  await requirePerson();
  const [{ gruppe }, all] = await Promise.all([searchParams, getShared()]);
  // Von der Seite einer Gruppe kommt man nur zu dem, was dort geteilt ist.
  const here = all === "unreachable" ? [] : all.filter(({ group }) => group === gruppe);
  const shared = here.length > 0 ? here : all;
  const from = here[0];
  return (
    <Page title="Pläne und Rezepte" back={from ? { href: `/wir/gruppe/${from.group}`, name: from.group_name } : { href: "/wir", name: "Wir" }} intro={from ? "Was in dieser Gruppe geteilt ist." : "Was deine Gruppen mit dir teilen."}>
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      <div className={styles.gallery}>
        {shared === "unreachable" ? <Empty icon="copy" title="Gerade nicht erreichbar">Versuch es später noch einmal.</Empty>
          : shared.length > 0 ? <Gallery covers={coversOf(shared, new Date())} />
          : <Empty icon="copy" title="Noch nichts geteilt">Teil einen Trainingsplan oder ein Rezept. Deine Gruppe bekommt eine Kopie, dein Original bleibt, wie es ist.</Empty>}
        {shared !== "unreachable" && <Actions><ButtonLink look="primary" icon="more" href={from ? `/wir/plaene/neu?gruppe=${from.group}` : "/wir/plaene/neu"}>Etwas teilen</ButtonLink></Actions>}
      </div>
    </Page>
  );
}
