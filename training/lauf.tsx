"use client";

import { type FormEvent, useState } from "react";
import { Button, Field, Notice } from "../ui/bausteine";
import { Sheet } from "../ui/blatt";
import { forecast } from "./ablauf";
import { type Body, burned } from "./kalorien";
import type { Outbox } from "./senden";
import styles from "./tafel.module.css";
import { DISTANCE, isDistance, readKilometres } from "./eingabe";
import { RUN } from "./programme";
import { runItem } from "./vorschlag";
import type { Goal } from "./ziel";

const [LEAST, MOST] = [5, 120];

/** Trägt einen Lauf ein, der gerade zu Ende ist. Ohne Netz wartet er wie ein Training auf dem Gerät. */
export function RunSheet({ usual, body, goal, outbox }: { usual: number | null; body: Body | null; goal: Goal; outbox: Outbox }) {
  const [problem, setProblem] = useState<{ minutes?: string; distance?: string }>();
  const [saved, setSaved] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const [minutes, distance] = [Number(values.get("minutes")), readKilometres(String(values.get("distance")))];
    if (!Number.isInteger(minutes) || minutes < LEAST || minutes > MOST) return setProblem({ minutes: `Gib ${LEAST} bis ${MOST} Minuten ein.` });
    if (distance === undefined || (distance !== null && (distance < DISTANCE.least || distance > DISTANCE.most))) return setProblem({ distance: "Gib 0,1 bis 100 Kilometer ein, oder lass das Feld leer." });
    if (distance !== null && !isDistance(distance, minutes * 60)) return setProblem({ distance: "Das wäre schneller als 30 km/h. Bitte prüf Minuten und Strecke." });
    setProblem(undefined);
    outbox.put({
      id: crypto.randomUUID(), startedAt: new Date(Date.now() - minutes * 60_000).toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      seconds: minutes * 60, name: "Lauf", program: RUN, goal, kcal: body && Math.min(burned(forecast([{ ...runItem(minutes) }]), body).total, 5000), sets: [{ exercise: "laufen", set: 1, seconds: minutes * 60 }],
      ...(distance !== null && { distance }),
    });
    setSaved(true);
    event.currentTarget.closest("dialog")?.close();
  };
  return (
    <>
      <Sheet icon="add" label="Lauf eintragen" title="Lauf eintragen">
        <form className={styles.run} onSubmit={submit} noValidate>
          <Field label="Wie viele Minuten?" name="minutes" inputMode="numeric" autoComplete="off" defaultValue={usual ?? 30} error={problem?.minutes} />
          <Field label="Strecke in km (freiwillig)" name="distance" inputMode="decimal" autoComplete="off" error={problem?.distance} />
          <p>Der Lauf zählt für jetzt. {body ? "Die Kalorien schätzt die App nur aus Dauer und Gewicht." : ""}</p>
          <Button type="submit" look="primary">Speichern</Button>
        </form>
      </Sheet>
      {saved && <div className={styles.saved}><Notice tone="good">Lauf eingetragen.</Notice></div>}
    </>
  );
}
