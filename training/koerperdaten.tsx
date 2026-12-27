"use client";

import { type FormEvent, useState } from "react";
import { Sheet } from "../ui/blatt";
import { Button, Notice } from "../ui/bausteine";
import { useRemembered } from "./gemerkt";
import type { Body } from "./kalorien";
import styles from "./training.module.css";

/** Dieselben Grenzen wie im Gewicht-Tab. */
const limits = { weight: [30, 350], height: [120, 230], age: [14, 100] } as const;
const within = (name: keyof typeof limits, value: unknown): value is number => typeof value === "number" && value >= limits[name][0] && value <= limits[name][1];
export const parseBody = (value: unknown): Body | null => {
  const body = value as Body | null;
  return body && within("weight", body.weight) && (body.height === null || within("height", body.height)) && (body.age === null || within("age", body.age)) ? body : null;
};

/** Gewicht, Größe und Alter für die Kalorien. Der Gewicht-Tab geht vor, was dort fehlt, kommt aus dem, was hier eingetragen wurde. */
export function useBody(person: string, tab: Body | null) {
  const [own, remember] = useRemembered("koerper", person, parseBody);
  return [tab ? { weight: tab.weight, height: tab.height ?? own?.height ?? null, age: tab.age ?? own?.age ?? null } : own ?? null, remember] as const;
}

/** `weight` ist das Gewicht aus dem Gewicht-Tab, dann fehlen nur Größe und Alter. */
export function BodySheet({ onSave, weight, known }: { onSave: (body: Body) => void; weight?: number; known?: Body | null }) {
  const [problem, setProblem] = useState<string>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => { const text = String(form.get(name)).trim().replace(",", "."); return text ? Number(text) : null; };
    const body = parseBody({ weight: weight ?? read("weight"), height: read("height"), age: read("age") });
    if (!body) return setProblem("Bitte prüf die Zahlen: Gewicht 30 bis 350 kg, Größe 120 bis 230 cm, Alter 14 bis 100 Jahre.");
    onSave(body);
    event.currentTarget.closest("dialog")?.close();
  };
  return (
    <Sheet icon="flame" label="Kalorien anzeigen" title="Für deine Kalorien">
      <form className={styles.body} onSubmit={submit} noValidate>
        <p>{weight === undefined ? "Im Gewicht-Tab wurde kein Gewicht gefunden." : "Im Gewicht-Tab fehlen Größe und Alter."} Diese Angaben bleiben auf diesem Gerät. {weight === undefined ? "Sobald du dort dein Gewicht einträgst, gilt der Gewicht-Tab." : "Sobald du sie dort einträgst, gilt der Gewicht-Tab."}</p>
        {weight === undefined && <label>Gewicht in kg<input name="weight" inputMode="decimal" autoComplete="off" defaultValue={known?.weight.toLocaleString("de-DE", { useGrouping: false })} /></label>}
        <label>Größe in cm<input name="height" inputMode="numeric" autoComplete="off" defaultValue={known?.height ?? undefined} /></label>
        <label>Alter in Jahren<input name="age" inputMode="numeric" autoComplete="off" defaultValue={known?.age ?? undefined} /></label>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Button type="submit" look="primary">Speichern</Button>
      </form>
    </Sheet>
  );
}
