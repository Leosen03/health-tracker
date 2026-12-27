"use client";

import { unstable_rethrow } from "next/navigation";
import { type ReactNode, startTransition, useEffect, useRef, useState } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { Card, Empty, Field, List, Notice, Section } from "../ui/bausteine";
import { type Found, answerFriend, askFriend, removeFriend, searchPeople, withdrawRequest } from "./aktionen";
import type { Circle } from "./daten";
import styles from "./freunde.module.css";
import { isName, tidyName } from "./name";
import { People, PersonRow, useSteps } from "./schritte";

/** So lange nach dem letzten Buchstaben geht die Suche los. */
const PAUSE = 300;

type Place = "incoming" | "search" | "friends" | "outgoing";
type Search = { kind: "idle" | "loading" } | { kind: "found"; people: Found[] } | { kind: "failed"; error: string };

/** Anfragen, Suche und Freunde. Jede Rückmeldung steht in dem Abschnitt, in dem getippt wurde. `common` sind die eigenen Gruppen mit den Kennungen der Mitglieder und der Eingeladenen. */
export function Friends({ circle: { friends, incoming, outgoing }, common }: { circle: Pick<Circle, "friends" | "incoming" | "outgoing">; common: { name: string; members: string[]; invited: string[] }[] }) {
  const { note, noteAt, button } = useSteps<Place>();
  const answers = (place: Place, person: Found) => (
    <>
      {button(place, person, "Annehmen", () => answerFriend(person.id, true))}
      {button(place, person, "Ablehnen", () => answerFriend(person.id, false), "plain")}
    </>
  );
  const remove = (person: Found) => {
    const names = (list: "members" | "invited") => common.filter((group) => group[list].includes(person.id)).map(({ name }) => `„${name}“`).join(", ");
    const [shared, asked] = [names("members"), names("invited")];
    // Wer nur eingeladen ist, sieht noch keine Werte. Die Einladung gilt aber weiter.
    const stays = (shared && ` In gemeinsamen Gruppen ändert sich nichts, dort seht ihr weiter die Werte voneinander: ${shared}.`) + (asked && ` Die Einladung in ${asked} bleibt offen.`);
    return button("friends", person, "Entfernen", () => removeFriend(person.id), "plain", `„${person.username}“ als Freund entfernen?${stays} Wollt ihr wieder Freunde sein, muss einer von euch neu anfragen.`);
  };
  /** Was man bei jemandem aus der Suche tun kann, hängt davon ab, wie man schon zueinander steht. */
  const fromSearch = (person: Found) => {
    const same = ({ id }: Found) => id === person.id;
    if (friends.some(same)) return { detail: "Ihr seid Freunde" };
    if (outgoing.some(same)) return { detail: "Angefragt" };
    if (incoming.some(same)) return { detail: "Hat dich angefragt", buttons: answers("search", person) };
    return { buttons: button("search", person, "Anfragen", () => askFriend(person.id)) };
  };

  return (
    <>
      {(incoming.length > 0 || note?.place === "incoming") && (
        <Section title="Anfragen an dich">
          <div className={styles.stack}>
            {incoming.length > 0 && <People label="Anfragen an dich">{incoming.map((person) => <PersonRow key={person.id} person={person} buttons={answers("incoming", person)} />)}</People>}
            {noteAt("incoming")}
          </div>
        </Section>
      )}
      <Section title="Freunde finden">
        <div className={styles.stack}>
          <Finder row={(person) => <PersonRow key={person.id} person={{ ...person, picture: null }} {...fromSearch(person)} />} />
          {noteAt("search")}
        </div>
      </Section>
      <Section title="Deine Freunde" footnote="Freunde sehen deinen Namen und dein Bild, aber keine Gesundheitswerte.">
        <div className={styles.stack}>
          {friends.length > 0
            ? <People label="Deine Freunde">{friends.map((person) => <PersonRow key={person.id} person={person} buttons={remove(person)} />)}</People>
            : <Empty icon="person" title="Noch keine Freunde">Such oben nach einem Benutzernamen. Befreundet seid ihr, sobald die andere Person zusagt.</Empty>}
          {noteAt("friends")}
        </div>
      </Section>
      {(outgoing.length > 0 || note?.place === "outgoing") && (
        <Section title="Von dir angefragt">
          <div className={styles.stack}>
            {outgoing.length > 0 && <People label="Von dir angefragt">{outgoing.map((person) => <PersonRow key={person.id} person={person} buttons={button("outgoing", person, "Zurückziehen", () => withdrawRequest(person.id), "plain")} />)}</People>}
            {noteAt("outgoing")}
          </div>
        </Section>
      )}
    </>
  );
}

/** Vorschläge beim Tippen. Gesucht wird erst ab drei Zeichen. */
function Finder({ row }: { row: (person: Found) => ReactNode }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Search>({ kind: "idle" });
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const name = tidyName(text);
  const wrong = name !== "" && !/^[a-z0-9_]{1,20}$/.test(name);
  const search = (next: string) => {
    const turn = ++latest.current;
    setText(next);
    clearTimeout(timer.current);
    if (!isName(tidyName(next))) return setResult({ kind: "idle" });
    setResult({ kind: "loading" });
    timer.current = setTimeout(() => startTransition(async () => {
      const answer = await searchPeople(next).catch((error) => {
        unstable_rethrow(error);
        return { error: "Keine Verbindung. Die Suche geht wieder, sobald du Netz hast." };
      });
      // Kam inzwischen ein anderes Suchwort, gilt dessen Ergebnis.
      if (turn === latest.current) startTransition(() => setResult("error" in answer ? { kind: "failed", error: answer.error } : { kind: "found", ...answer }));
    }), PAUSE);
  };

  const people = result.kind === "found" ? result.people : [];
  return (
    <>
      <Card>
        <WhenReady>
          <Field label="Benutzername" type="search" value={text} onChange={(event) => search(event.target.value)} hint="Ab drei Zeichen kommen Vorschläge."
            error={wrong ? "Namen haben höchstens 20 Zeichen: a bis z, Ziffern und Unterstrich." : undefined}
            maxLength={40} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        </WhenReady>
      </Card>
      {people.length > 0 && <List label="Vorschläge">{people.map(row)}</List>}
      <p role="status" className={styles.searching}>
        {result.kind === "loading" ? "Wird gesucht …" : result.kind === "found" ? (people.length === 0 ? `Niemand gefunden, dessen Name mit „${name}“ beginnt.` : people.length === 5 ? "Die ersten fünf Treffer. Tipp weiter, um genauer zu suchen." : `${people.length} Treffer`) : ""}
      </p>
      {result.kind === "failed" && <Notice tone="low">{result.error}</Notice>}
    </>
  );
}
