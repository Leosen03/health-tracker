"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState } from "react";
import { Avatar } from "../freunde/bild";
import type { Told } from "../freunde/aktionen";
import type { Member } from "../freunde/daten";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, Button, Notice } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { shareItem } from "./aktionen";
import { Picture } from "./bild";
import type { Choice } from "./geteilt";
import styles from "./teilen.module.css";

export type Audience = { id: string; name: string; others: Pick<Member, "id" | "username" | "picture">[] };

export function ShareForm({ choices, groups, chosen }: { choices: Choice[]; groups: Audience[]; chosen: string }) {
  const [picked, setWhat] = useState(choices[0]!.id);
  const [aim, setGroup] = useState(chosen);
  // Das Gewählte kann inzwischen auf einem anderen Gerät gelöscht sein. Dann gilt das erste, das noch da ist.
  const { id: what, kind } = choices.find(({ id }) => id === picked) ?? choices[0]!;
  const { id: group } = groups.find(({ id }) => id === aim) ?? groups[0]!;

  // Dieselbe Kennung, solange sich nichts ändert: Noch einmal gesendet wird nichts doppelt geteilt.
  const [sent, setSent] = useState({ id: "", wish: "" });
  const [state, action, pending] = useActionState(async (): Promise<Told> => {
    const wish = `${what} ${group}`;
    const id = sent.wish === wish ? sent.id : crypto.randomUUID();
    setSent({ id, wish });
    try {
      return await shareItem(id, group, kind, what);
    } catch (error) {
      unstable_rethrow(error); // Auch der Sprung zur geteilten Kopie ist für Next.js ein Fehler.
      return { error: "Keine Verbindung. Versuch es noch einmal. Doppelt geteilt wird dabei nichts." };
    }
  }, undefined);

  return (
    <form action={action} className={styles.form}>
      <WhenReady>
        <fieldset className={styles.what}>
          <legend>Was?</legend>
          <div>{choices.map(({ id, name, detail, art }) => (
            <label key={id}><input type="radio" name="was" checked={what === id} onChange={() => setWhat(id)} /><Picture art={art} /><strong>{name}</strong><small>{detail}</small></label>
          ))}</div>
        </fieldset>
        <fieldset className={styles.whom}>
          <legend>Mit welcher Gruppe?</legend>
          <div>{groups.map(({ id, name, others }) => (
            <label key={id}>
              <input type="radio" name="gruppe" checked={group === id} onChange={() => setGroup(id)} />
              <span className={styles.faces}>{others.length > 0 ? others.map((person) => <Avatar key={person.id} person={person} />) : <Icon name="circles" />}</span>
              <span><strong>{name}</strong><small>{others.length > 0 ? others.map(({ username }) => username).join(", ") : "Noch bist du allein"}</small></span>
              <span className={styles.mark}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg></span>
            </label>
          ))}</div>
        </fieldset>
        <div className={styles.note}>
          <strong>Die Gruppe sieht</strong>
          <p>{kind === "plan" ? "Übungen, Sätze, Wiederholungen und Pausen. Deine Gewichte und Trainings bleiben bei dir." : "Name, Zutaten, Nährwerte und deine Angaben zum Rezept. Dein Foto und was du isst, bleiben bei dir."}</p>
        </div>
        {!pending && state && "error" in state && <Notice tone="bad">{state.error}</Notice>}
        <div>
          <Actions><Button type="submit" look="primary" pending={pending}>Kopie teilen</Button></Actions>
          <p className={styles.foot}>Du kannst sie jederzeit zurückziehen. Schon übernommene Kopien bleiben. Teilst du dasselbe noch einmal, ersetzt es die alte Kopie.</p>
        </div>
      </WhenReady>
    </form>
  );
}
