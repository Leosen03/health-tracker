import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RefreshWhenRemembered } from "../../../../freigaben/auffrischen";
import { getCircle } from "../../../../freunde/daten";
import { InviteAnswer } from "../../../../freunde/einladung";
import styles from "../../../../freunde/freunde.module.css";
import { MetricList } from "../../../../freunde/gruppen";
import { GroupCircles } from "../../../../freunde/kreise";
import { People, PersonRow } from "../../../../freunde/schritte";
import { RefreshOnReturn } from "../../../../heute/aktualisieren";
import { requirePerson } from "../../../../konto/sitzung";
import { ButtonLink, Empty, Notice, Page, Section } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Einladung – Health Tracker" };

const back = { href: "/wir", name: "Wir" };

export default async function InvitationPage({ params }: PageProps<"/wir/einladung/[id]">) {
  await requirePerson();
  const [{ id }, { profile, groups, invitations }] = await Promise.all([params, getCircle()]);
  if (groups.some((group) => group.id === id)) redirect(`/wir/gruppe/${id}`);
  const invitation = invitations.find((one) => one.id === id);
  if (!invitation) {
    return <Page title="Einladung" back={back}><RefreshOnReturn /><Empty icon="circles" title="Diese Einladung gilt nicht mehr" action={<ButtonLink href="/wir">Zu „Wir“</ButtonLink>}>Sie wurde zurückgezogen, oder du hast sie schon beantwortet.</Empty></Page>;
  }
  const { name, by, metrics, members, open } = invitation;
  return (
    <Page title={name} back={back} intro={by ? `${by} lädt dich in diese Gruppe ein.` : "Du bist in diese Gruppe eingeladen."}>
      <RefreshWhenRemembered version={randomUUID()} />
      <RefreshOnReturn />
      <div className={styles.sign}><GroupCircles people={[...members, ...(profile ? [{ ...profile, open: true }] : [])]} metrics={metrics} /></div>
      <Section title="Mitglieder" footnote={open > 0 ? `${open === 1 ? "Eine weitere Person ist" : `${open} weitere Personen sind`} eingeladen.` : undefined}>
        <People label="Mitglieder">{members.map((person) => <PersonRow key={person.id} person={person} detail={person.lead ? "Leitet die Gruppe" : undefined} />)}</People>
      </Section>
      <Section title="Das teilst du mit der Gruppe">
        <div className={styles.stack}>
          <MetricList label="Geteilte Messwerte" metrics={metrics} />
          <Notice>Auch wer später dazukommt, sieht diese Werte. Einzelne lassen sich danach nicht abschalten. Austreten kannst du jederzeit, dann sieht die Gruppe nichts mehr von dir.</Notice>
          <InviteAnswer invitation={{ id, metrics }} />
        </div>
      </Section>
    </Page>
  );
}
