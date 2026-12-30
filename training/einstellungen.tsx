"use client";

import type { ReactNode } from "react";
import { Choices } from "../ui/auswahl";
import { Sheet } from "../ui/blatt";
import { List, Row } from "../ui/bausteine";
import { useRemembered } from "./gemerkt";
import { PATH } from "./programme";
import styles from "./training.module.css";
import { durations, parseDays, parseMinutes, usualDays, weekdays } from "./woche";
import { type Goal, goals, parseGoal } from "./ziel";

/** Ziel, Trainingstage und Dauer. Liegen auf dem Gerät. Ist hier noch kein Ziel gewählt, gilt das gespeicherte. */
export function useSetup(person: string, stored?: Goal | null) {
  const [goal, setGoal] = useRemembered("ziel", person, parseGoal);
  const [days, setDays] = useRemembered("tage", person, parseDays);
  const [minutes, setMinutes] = useRemembered("dauer", person, parseMinutes);
  return { goal: goal ?? stored ?? "build", days: days ?? usualDays, minutes: minutes ?? null, /** Auf dem Server und beim ersten Zeichnen ist noch unbekannt, was auf dem Gerät steht. */ ready: days !== undefined, setGoal, setDays, setMinutes };
}

const short = (day: number) => weekdays[day]!.slice(0, 2);
const PLAN = 0;

type Values = ReturnType<typeof useSetup>;
type OwnPlan = { name: string; count: number };

/** Eigene Pläne gelten so, wie sie dastehen. Dann lassen sich hier nur die Tage wählen. */
export function SetupForm({ goal, days, minutes, setGoal, setDays, setMinutes, own }: Values & { own?: OwnPlan }) {
  const toggle = (day: number) => {
    const next = days.includes(day) ? days.filter((other) => other !== day) : [...days, day].sort();
    // Ein Tag bleibt immer übrig.
    if (next.length) setDays(next);
  };
  return (
    <div className={styles.setupForm}>
      {!own && <div>
        <Choices legend="Dein Ziel" name="ziel" options={(Object.keys(goals) as Goal[]).map((key) => ({ value: key, label: goals[key].name }))} chosen={goal} onChoose={setGoal} />
        <p>{goals[goal].about}</p>
      </div>}
      <fieldset className={styles.pick}>
        <legend>An welchen Tagen?</legend>
        <div>
          {weekdays.map((name, day) => (
            <label key={name}><input type="checkbox" aria-label={name} checked={days.includes(day)} onChange={() => toggle(day)} />{short(day)}</label>
          ))}
        </div>
        <p aria-live="polite">{own ? (own.count === days.length ? "Zu jedem Tag gehört ein festes Training." : "Deine Trainings laufen reihum weiter, auch in die nächste Woche.") : days.length <= 2 ? "Jedes Training ist für den ganzen Körper." : days.length === 4 ? "Zu jedem Tag gehört ein fester Teil des Plans." : "Der Plan läuft reihum weiter, auch in die nächste Woche."}</p>
      </fieldset>
      {!own && <div className={styles.length}>
        <Choices legend="Wie lange?" name="dauer" options={[{ value: PLAN, label: "Volle Länge" }, ...durations.map((value) => ({ value, label: `${value} Min.` }))]} chosen={minutes ?? PLAN} onChoose={(value) => setMinutes(value === PLAN ? null : value)} />
        <p>Kürzer heißt weniger Sätze und Übungen, länger heißt mehr Sätze. Die wichtigsten Übungen bleiben.</p>
      </div>}
    </div>
  );
}

export function Setup({ children, ...values }: Values & { own?: OwnPlan; children?: ReactNode }) {
  const { goal, days, minutes, own } = values;
  return (
    <div className={styles.setup}>
      <p><strong>{own ? own.name : goals[goal].name}</strong><span>{days.length === 7 ? "Jeden Tag" : days.map(short).join(", ")}{own ? "" : minutes ? `, ${minutes} Minuten` : ", volle Länge"}</span></p>
      <Sheet label="Anpassen" title="Dein Training"><SetupForm {...values} /></Sheet>
      {children}
    </div>
  );
}

/** Zwei Wege zu einem eigenen Plan. */
export const NewPlan = ({ label = "Neuer Plan" }: { label?: string }) => (
  <Sheet icon="add" label={label} title="Neuer Plan">
    <List label="Neuer Plan">
      <Row name="Vorschlagen lassen" detail="Nach Ziel, Ort und Zeit. Mit Kalorien, Schritten und Läufen." badge={{ icon: "star", color: "#bf4009" }} href={`${PATH}/vorschlag`} />
      <Row name="Selbst zusammenstellen" detail="Leer anfangen oder ein fertiges Programm anpassen." badge={{ icon: "pen", color: "#5856d6" }} href={`${PATH}/plan/neu`} />
    </List>
  </Sheet>
);
