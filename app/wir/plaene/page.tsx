import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { RefreshWhenRemembered } from "../../../freigaben/auffrischen";
import { RefreshOnReturn } from "../../../heute/aktualisieren";
import { requirePerson } from "../../../konto/sitzung";
import { getShared } from "../../../teilen/daten";
import { toCover } from "../../../teilen/geteilt";
import { Gallery } from "../../../teilen/karten";
import styles from "../../../teilen/teilen.module.css";
import { Actions, ButtonLink, Empty, Page } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Pläne und Rezepte – Health Tracker" };

export default async function SharedPage() {
  await requirePerson();
  const shared = await getShared();
  const now = new Date();
  return (
    <Page title="Pläne und Rezepte" back={{ href: "/wir", name: "Wir" }} intro="Was deine Gruppen mit dir teilen.">
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      <div className={styles.gallery}>
        {shared === "unreachable" ? <Empty icon="copy" title="Gerade nicht erreichbar">Versuch es später noch einmal.</Empty>
          : shared.length > 0 ? <Gallery covers={shared.map((one) => toCover(one, now))} />
          : <Empty icon="copy" title="Noch nichts geteilt">Teil einen Trainingsplan oder ein Rezept. Deine Gruppe bekommt eine Kopie, dein Original bleibt, wie es ist.</Empty>}
        {shared !== "unreachable" && <Actions><ButtonLink look="primary" icon="more" href="/wir/plaene/neu">Etwas teilen</ButtonLink></Actions>}
      </div>
    </Page>
  );
}
