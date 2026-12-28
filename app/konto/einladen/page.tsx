import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Invites } from "../../../konto/einladen";
import { requirePerson } from "../../../konto/sitzung";
import { getInvites, isRegistrationOpen } from "../../../konto/zugang";
import { Page } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Jemanden einladen – Health Tracker" };

export default async function InvitePage() {
  await requirePerson();
  if (!isRegistrationOpen()) redirect("/konto");
  return (
    <Page title="Jemanden einladen" back={{ href: "/konto", name: "Konto" }} intro="Mit einem Einladungscode legt jemand ein eigenes Konto an. Befreundet seid ihr damit noch nicht, und Werte seht ihr voneinander auch keine.">
      <Invites invites={await getInvites()} />
    </Page>
  );
}
