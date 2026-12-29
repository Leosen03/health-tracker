import type { Metadata } from "next";
import { loadHabits } from "../../gewohnheiten/heute";
import { EveningReport } from "../../heute/berichte";
import { requirePerson } from "../../konto/sitzung";
import { Page } from "../../ui/bausteine";

export const metadata: Metadata = { title: "Rückblick – Health Tracker" };

export default async function EveningPage() {
  await requirePerson();
  return (
    <Page title="Rückblick" back={{ href: "/", name: "Heute" }}>
      <EveningReport habits={loadHabits()} />
    </Page>
  );
}
