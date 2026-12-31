import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { RefreshWhenRemembered } from "../../../../freigaben/auffrischen";
import { RefreshOnReturn } from "../../../../heute/aktualisieren";
import { requirePerson } from "../../../../konto/sitzung";
import { Contents, Facts, Hero } from "../../../../teilen/ansicht";
import { getShared } from "../../../../teilen/daten";
import { Take, Withdraw } from "../../../../teilen/uebernehmen";
import { ButtonLink, Empty, Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Geteilt – Health Tracker" };

const back = { href: "/wir/plaene", name: "Pläne und Rezepte" };

export default async function SharedItemPage({ params }: PageProps<"/wir/plaene/[id]">) {
  await requirePerson();
  const [{ id }, found] = await Promise.all([params, getShared()]);
  if (found === "unreachable") return <Page title="Geteilt" back={back}><RefreshOnReturn /><Empty icon="copy" title="Gerade nicht erreichbar">Versuch es später noch einmal.</Empty></Page>;
  const shared = found.find((one) => one.id === id);
  // Ob es das in einer anderen Gruppe gibt, geht Außenstehende nichts an.
  if (!shared) return <Page title="Geteilt" back={back}><RefreshOnReturn /><Empty icon="copy" title="Das wird hier nicht mehr geteilt" action={<ButtonLink href={back.href}>Alle ansehen</ButtonLink>}>Vielleicht wurde es zurückgezogen oder durch eine neue Kopie ersetzt.</Empty></Page>;
  const { name, kind, by, copy, taken, may_delete } = shared;
  return (
    <Page title={name} back={back}>
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      <Hero shared={shared} />
      {shared.kind === "recipe" && <Facts {...shared} />}
      <Take id={id} name={name} kind={kind} by={by} copy={copy} taken={taken} />
      <Contents shared={shared} />
      {may_delete && <Withdraw id={id} name={name} mine={by.me} />}
    </Page>
  );
}
