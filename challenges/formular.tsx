"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState } from "react";
import type { Told } from "../freunde/aktionen";
import { WhenReady } from "../tagebuch/bereit";
import { Choices } from "../ui/auswahl";
import { Actions, Button, Card, Notice } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { startChallenge } from "./aktionen";
import { type ChallengeMetric, type Kind, amount, goalOf, inWords, lengths, metricNames, metricsFor, paces } from "./challenge";
import styles from "./challenges.module.css";

export type Choice = { id: string; name: string; metrics: ChallengeMetric[]; people: number };

const kinds = [{ value: "race", icon: "trophy", name: "Gegeneinander", detail: "Wer kommt am höchsten?" }, { value: "together", icon: "circles", name: "Zusammen", detail: "Ein Gipfel für alle" }] as const;
const lengthNames: Record<number, string> = { 7: "1 Woche", 14: "2 Wochen", 30: "30 Tage" };
const rhythm: Record<ChallengeMetric, string> = { steps: "am Tag", sleep_minutes: "pro Nacht", gym: "in der Woche" };

export function ChallengeForm({ groups, chosen }: { groups: Choice[]; chosen: string }) {
  const [group, setGroup] = useState(chosen);
  const [kind, setKind] = useState<Kind>("race");
  const [metric, setMetric] = useState<ChallengeMetric>();
  const [days, setDays] = useState(7);
  const [pace, setPace] = useState<Partial<Record<ChallengeMetric, number>>>({});
  const { metrics, people } = groups.find(({ id }) => id === group)!;
  const possible = metricsFor[kind].filter((one) => metrics.includes(one));
  const counted = metric && possible.includes(metric) ? metric : possible[0];
  const wish = counted && { group, kind, metric: counted, days, goal: goalOf(kind, counted, days, pace[counted] ?? paces[counted].usual, people) };

  // Dieselbe Kennung, solange sich nichts ändert: Noch einmal gesendet entsteht keine zweite Challenge. Andere Angaben sind eine andere.
  const [sent, setSent] = useState({ id: "", wish: "" });
  const [state, action, pending] = useActionState(async (): Promise<Told> => {
    const text = JSON.stringify(wish);
    const id = sent.wish === text ? sent.id : crypto.randomUUID();
    setSent({ id, wish: text });
    try {
      return await startChallenge(id, wish!);
    } catch (error) {
      unstable_rethrow(error); // Auch der Sprung zur neuen Challenge ist für Next.js ein Fehler.
      return { error: "Keine Verbindung. Versuch es noch einmal. Doppelt entsteht die Challenge dabei nicht." };
    }
  }, undefined);

  const { usual, step, min, max } = paces[counted ?? "steps"];
  const now = (counted && pace[counted]) ?? usual;
  const move = (by: number) => counted && setPace({ ...pace, [counted]: Math.min(max, Math.max(min, now + by)) });
  const paceText = counted === "steps" ? now.toLocaleString("de-DE") : counted ? amount(counted, now) : "";

  return (
    <form action={action} className={styles.form}>
      <WhenReady>
        {groups.length > 1 && <Choices legend="Mit wem?" name="gruppe" options={groups.map(({ id, name }) => ({ value: id, label: name }))} chosen={group} onChoose={setGroup} />}
        <fieldset className={styles.kinds}>
          <legend>Wie spielt ihr?</legend>
          <div>{kinds.map(({ value, icon, name, detail }) => <label key={value}><input type="radio" name="art" checked={kind === value} onChange={() => setKind(value)} /><Icon name={icon} /><strong>{name}</strong><small>{detail}</small></label>)}</div>
        </fieldset>
        {!counted || !wish ? <Notice>{metrics.length > 0 ? "Für ein Rennen teilt diese Gruppe nichts Passendes. Zusammen geht es." : "Diese Gruppe teilt weder Schritte noch Schlafdauer noch Gym. Dafür braucht ihr eine neue Gruppe."}</Notice> : (
          <>
            <Choices legend="Was zählt?" name="messwert" options={possible.map((value) => ({ value, label: metricNames[value] }))} chosen={counted} onChoose={setMetric} />
            <Choices legend="Wie lange?" name="dauer" options={lengths.map((value) => ({ value, label: lengthNames[value]! }))} chosen={days} onChoose={setDays} />
            <fieldset className={styles.kinds}>
              <legend>Wo ist der Gipfel?</legend>
              <Card>
                <span className={styles.goal}>
                  <button type="button" aria-label="Niedriger" aria-disabled={now <= min} onClick={() => move(-step)}><Icon name="minus" /></button>
                  <output><strong>{amount(counted, wish.goal)}</strong><span>{counted === "steps" ? "Schritte" : inWords(counted, wish.goal).replace(`${amount(counted, wish.goal)} `, "")}{kind === "race" ? ", für jede Person" : people > 1 ? ` zusammen, bei ${people} Personen je` : " zusammen, für dich"} {paceText} {rhythm[counted]}</span></output>
                  <button type="button" aria-label="Höher" aria-disabled={now >= max} onClick={() => move(step)}><Icon name="more" /></button>
                </span>
              </Card>
            </fieldset>
            <Notice>Es geht heute los. Alle in der Gruppe sehen die Challenge und entscheiden selbst, ob sie mitmachen. Wer mitmacht, sieht deine Summe seit dem Start. Wer täglich nachsieht, kann daraus ablesen, wie viel an einem Tag dazukam.</Notice>
            {!pending && state && "error" in state && <Notice tone="bad">{state.error}</Notice>}
            <Actions><Button type="submit" look="primary" pending={pending}>Challenge starten</Button></Actions>
          </>
        )}
      </WhenReady>
    </form>
  );
}
