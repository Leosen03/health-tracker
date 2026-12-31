"use client";

import type { Period } from "../diagramme/zeitraum";
import { useToday } from "../gewohnheiten/haken";
import { useSetup } from "./einstellungen";
import type { Workout } from "./eingabe";
import type { Body } from "./kalorien";
import { TotalsView } from "./kopf";
import { useBody } from "./koerperdaten";
import { RunSheet } from "./lauf";
import { useOutbox } from "./senden";
import { type Drawn, Routes } from "./strecke";
import { type Stored, type Totals, withWaiting } from "./summen";
import type { TrainingGoals } from "./tagesziele";
import { History } from "./verlauf";
import { type Fact, kilometres } from "./zahlen";

/** Fehlt ein Wert bei allen Läufen, steht ein Strich da und nie eine 0. */
const orDash = (label: string, known: number, count: number, value: string): Fact => (count && !known ? { label, value: "–", said: "unbekannt" } : { label, value });
const facts = ({ count, kcal, meters, known }: Totals): Fact[] => [
  { label: count === 1 ? "Lauf" : "Läufe", value: count.toLocaleString("de-DE") },
  orDash("Distanz (km)", known.meters, count, kilometres(meters)),
  orDash("Kalorien", known.kcal, count, kcal.toLocaleString("de-DE")),
];
/** Für wie viele Läufe Distanz und Kalorien gelten, wenn es nicht alle sind. */
function note({ count, known }: Totals) {
  const partly = [["Distanz", known.meters], ["Kalorien", known.kcal]] as const;
  return partly.filter(([, of]) => of > 0 && of < count).map(([name, of]) => `${name} für ${of} von ${count} Läufen.`).join(" ") || undefined;
}

/** Summen und Liste der eigenen Läufe. Laufen am Ende eines Krafttrainings gehört zum Workout. */
export function Runs({ person, today: first, period, stored, runs, routes, before, tab, goals }: {
  person: string; today: string; period: Period; stored: Stored | null; runs: Workout[] | null; routes: Drawn[]; before?: string; tab: Body | null; goals: TrainingGoals | null;
}) {
  const today = useToday(first);
  const outbox = useOutbox(person, stored && [...stored.saved, ...(runs ?? []).map(({ id }) => id)]);
  const { goal } = useSetup(person, goals?.goal);
  const [body] = useBody(person, tab);
  // Der Knopf steht immer beim ersten Abschnitt, damit niemand an den Strecken vorbei suchen muss.
  const sheet = <RunSheet usual={goals?.runMinutes ?? null} body={body} goal={goal} outbox={outbox} />;
  return (
    <>
      <TotalsView period={period} today={today} totals={stored && withWaiting(stored, outbox.waiting, period, "runs")} facts={facts} note={note} />
      <Routes routes={routes}>{sheet}</Routes>
      <History key={before} kind="runs" before={before} outbox={outbox} workouts={runs}>{!routes.length && sheet}</History>
    </>
  );
}
