"use client";

import { type ReactNode, useState } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, ButtonLink, Card, Empty, Field, Section } from "../ui/bausteine";
import type { Circle, Group } from "./daten";
import styles from "./freunde.module.css";
import { inviteFriend, leaveGroup, removeMember, renameGroup, withdrawInvite } from "./gruppen-aktionen";
import { People, PersonRow, useSteps } from "./schritte";

const SEATS = 4;

/** Mitglieder, Einladungen, Umbenennen und Austritt. `me` ist die eigene öffentliche Kennung, `children` steht zwischen den Personen und den Einstellungen. */
export function GroupPeople({ group, friends, me, children }: { group: Group; friends: Circle["friends"]; me: string; children: ReactNode }) {
  const { noteAt, button } = useSteps<"members" | "invite" | "name" | "leave">();
  const [name, setName] = useState(group.name);
  const self = { id: group.id, username: group.name };
  const inside = new Set([...group.members, ...group.invited].map(({ id }) => id));
  const others = friends.filter(({ id }) => !inside.has(id));
  const free = SEATS - inside.size;
  const last = group.members.length === 1;

  return (
    <>
      <Section title="Mitglieder" footnote={free > 0 ? `Noch ${free === 1 ? "ein Platz" : `${free} Plätze`} frei. Offene Einladungen zählen mit.` : "Alle vier Plätze sind belegt. Offene Einladungen zählen mit."}>
        <div className={styles.stack}>
          <People label="Mitglieder">
            {group.members.map((person) => (
              <PersonRow key={person.id} person={person} detail={[person.id === me && "Du", person.lead && "Leitet die Gruppe"].filter(Boolean).join(" · ") || undefined}
                buttons={group.lead && person.id !== me && button("members", person, "Entfernen", () => removeMember(group.id, person.id), "plain", `„${person.username}“ aus der Gruppe entfernen? Danach seht ihr in dieser Gruppe nichts mehr voneinander.`)} />
            ))}
            {group.invited.map((person) => (
              <PersonRow key={person.id} person={person} detail="Eingeladen, sieht noch keine Werte"
                buttons={(group.lead || person.mine) && button("members", person, "Zurückziehen", () => withdrawInvite(group.id, person.id), "plain")} />
            ))}
          </People>
          {noteAt("members")}
        </div>
      </Section>
      {free > 0 && (
        <Section title="Freunde einladen" footnote="Wer die Einladung annimmt, sieht die Werte aller Mitglieder und teilt die eigenen.">
          <div className={styles.stack}>
            {others.length > 0
              ? <People label="Freunde einladen">{others.map((person) => <PersonRow key={person.id} person={person} buttons={button("invite", person, "Einladen", () => inviteFriend(group.id, person.id))} />)}</People>
              : <Empty icon="person" title={friends.length > 0 ? "Alle deine Freunde sind schon dabei" : "Noch keine Freunde"} action={<ButtonLink href="/wir/freunde">Freunde finden</ButtonLink>}>Einladen kannst du nur, mit wem du befreundet bist.</Empty>}
            {noteAt("invite")}
          </div>
        </Section>
      )}
      {free === 0 && noteAt("invite")}
      {children}
      {group.lead && (
        <Section title="Name der Gruppe">
          <div className={styles.stack}>
            <Card>
              <WhenReady>
                <Field label="Name" value={name} onChange={({ target }) => setName(target.value)} hint="Umbenennen kann nur, wer die Gruppe leitet." maxLength={60} autoComplete="off" />
                <Actions>{button("name", self, "Umbenennen", () => renameGroup(group.id, name))}</Actions>
              </WhenReady>
            </Card>
            {noteAt("name")}
          </div>
        </Section>
      )}
      <Section title="Austreten" footnote={last ? "Du bist allein in dieser Gruppe. Trittst du aus, verschwindet sie." : "Danach sieht die Gruppe nichts mehr von dir und du nichts mehr von ihr."}>
        <WhenReady>
          <div className={styles.stack}>
            <Actions>{button("leave", self, "Gruppe verlassen", () => leaveGroup(group.id), "danger", `„${group.name}“ verlassen? ${last ? "Die Gruppe verschwindet damit." : "Zurück kommst du nur mit einer neuen Einladung."}`)}</Actions>
            {noteAt("leave")}
          </div>
        </WhenReady>
      </Section>
    </>
  );
}
