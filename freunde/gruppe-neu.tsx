"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState } from "react";
import { type GroupMetric, allMetrics, groupMetrics } from "../freigaben/messwerte";
import styles from "../konto/einstellungen.module.css";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, Button, Card, Field, List, Notice, Section, SwitchRow } from "../ui/bausteine";
import type { Told } from "./aktionen";
import { createGroup } from "./gruppen-aktionen";

/** Name und Messwerte festlegen. Vorausgewählt ist nichts. */
export function GroupForm() {
  const [name, setName] = useState("");
  const [metrics, setMetrics] = useState<GroupMetric[]>([]);
  // Dieselbe Kennung, solange sich nichts ändert: Noch einmal gesendet entsteht keine zweite Gruppe. Andere Angaben sind eine andere Gruppe.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState(async (): Promise<Told> => {
    try {
      return await createGroup(id, name, metrics);
    } catch (error) {
      unstable_rethrow(error); // Auch der Sprung zur neuen Gruppe ist für Next.js ein Fehler.
      return { error: "Keine Verbindung. Versuch es noch einmal. Doppelt entsteht die Gruppe dabei nicht." };
    }
  }, undefined);

  return (
    <form action={action}>
      <Section title="Name">
        <Card>
          <WhenReady><Field label="Name der Gruppe" name="name" value={name} onChange={({ target }) => { setName(target.value); setId(crypto.randomUUID()); }} hint="Den Namen sehen auch alle, die du einlädst." maxLength={60} autoComplete="off" required /></WhenReady>
        </Card>
      </Section>
      <Section title="Das teilt ihr">
        <div className={styles.stack}>
          <WhenReady>
            <List label="Messwerte">
              {allMetrics.map((metric) => (
                <SwitchRow key={metric} name={groupMetrics[metric].name} detail={groupMetrics[metric].shows} checked={metrics.includes(metric)} onChange={({ target: { checked } }) => {
                  setMetrics(checked ? [...metrics, metric] : metrics.filter((other) => other !== metric));
                  setId(crypto.randomUUID());
                }} />
              ))}
            </List>
          </WhenReady>
          <Notice>Du teilst diese Werte mit allen Mitgliedern, auch mit denen, die später dazukommen. Die Auswahl lässt sich danach nicht ändern. Austreten kannst du jederzeit.</Notice>
          {!pending && state && "error" in state && <Notice tone="bad">{state.error}</Notice>}
        </div>
        <Actions><Button type="submit" look="primary" pending={pending}>Gruppe erstellen</Button></Actions>
      </Section>
    </form>
  );
}
