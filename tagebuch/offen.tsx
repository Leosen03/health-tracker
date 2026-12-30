"use client";

import { type ReactNode, useState } from "react";
import { localDay } from "../diagramme/zeitraum";
import { useToday } from "../gewohnheiten/haken";
import { dateOf } from "../heute/texte";
import { Section } from "../ui/bausteine";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import { WhenReady } from "./bereit";
import { applied, changes, parseInput } from "./eingabe";
import type { Entry, Field } from "./eintrag";
import { LOOK_BACK, courseOf } from "./koffein";
import { DayList } from "./liste";
import { Paper } from "./papier";
import styles from "./seite.module.css";
import type { Snapshot } from "./senden";
import { type DayState, stateOf } from "./tag";
import { DaySheet, type Tell } from "./tagesblatt";
import type { Drop } from "./tropfen";
import { CaffeineCourse } from "./verlauf";
import { add, useQueue, wake } from "./warten";
import { localTime } from "./zeit";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

type Props = {
  owner: string;
  rows: Entry[];
  fields: Field[];
  /** Wann der Server die Zeilen gelesen hat. Was später gespeichert wurde, fehlt darin. */
  now: number;
  /** Der heutige Tag, bis der Browser den des Geräts kennt. */
  first: string;
  /** Ein bestimmter Tag statt des heutigen. */
  fixed?: string;
  /** Übliche Schlafenszeit in Minuten ab Mitternacht, null heißt unbekannt. Ohne Angabe gibt es keinen Verlauf. */
  bedtime?: number | null;
  /** Steht darunter. */
  children?: ReactNode;
};

/** Das Tagebuch: der offene Tag, der Verlauf des Koffeins und die letzten Tage. Mit `fixed` nur dieser eine Tag. */
export function Diary({ owner, rows: read, fields, now, first, fixed, bedtime, children }: Props) {
  const today = useToday(first);
  const day = fixed ?? today;
  const queue = useQueue(owner);
  const [refused, setRefused] = useState<string>();
  const rows = queue.inputs.reduce((list, { input, savedAt }) => (savedAt === null || savedAt > now ? applied(list, input) : list), read);
  const state = stateOf(rows, day);

  const tell: Tell = (raw, { at, fresh } = {}) => {
    const timeZone = zone();
    const when = at ?? new Date();
    const parsed = parseInput({ ...raw, id: crypto.randomUUID(), day: fresh && !fixed ? localDay(when, timeZone) : day, at: when.toISOString(), timeZone }, fields, new Date());
    const writes = "error" in parsed ? parsed : changes(rows, parsed.input);
    const problem = "error" in writes ? writes.error : undefined;
    // Felder zeigen ihren Fehler selbst und nennen den Zeitpunkt des Tippens. Knöpfe tun beides nicht.
    if (!at) setRefused(problem);
    if ("input" in parsed && !("error" in writes) && writes.length > 0) add(parsed.input);
    return problem;
  };

  const last = queue.inputs.findLast(({ savedAt }) => savedAt !== null);
  const waits = queue.inputs.some(({ savedAt }) => savedAt === null);
  const sheet = (
    <div className={styles.form}>
      <div className={styles.sheet}>
        <Paper drops={dropsOf(state)} splash={queue.last} />
        <p role="status" className={styles.done}>{!waits && queue.last !== null && last?.input.day === day && <><Icon name="check" />Gespeichert um {localTime(new Date(queue.last), zone()).slice(11)}</>}</p>
      </div>
      <WhenReady>
        <DaySheet key={day} state={state} fields={fields} live={day === today} tell={tell} />
      </WhenReady>
    </div>
  );

  return (
    <div className={styles.diary}>
      {fixed ? sheet : <Section title={`Heute, ${dateOf(day, day)}`}>{sheet}</Section>}
      {bedtime !== undefined && <Caffeine rows={rows} at={Math.max(now, ...queue.inputs.map(({ input }) => Date.parse(input.at)))} bedtime={bedtime} />}
      {!fixed && <Section title="Letzte Einträge"><DayList rows={rows} fields={fields} today={today} /></Section>}
      {children}
      <Waiting queue={queue} problem={refused ?? queue.rejected ?? undefined} />
    </div>
  );
}

/** Der Tropfen des Tages. Er fällt mit der ersten Angabe. Seine Kennung kommt vom Datum, damit er liegen bleibt, wenn eine Zeile geht. */
function dropsOf(state: DayState): Drop[] {
  const { day, ratings, custom, note, caffeine, alcohol, breathing, meditation } = state;
  const [mood, energy, stress] = [ratings.mood, ratings.energy, ratings.stress].map((steps) => steps.at(-1)?.value ?? null) as [number | null, number | null, number | null];
  if ([mood, energy, stress, note, caffeine, alcohol, breathing, meditation].every((value) => value === null) && Object.keys(custom).length === 0) return [];
  const [year, month, date] = day.split("-") as [string, string, string];
  return [{ id: `${year}${month}${date}-${month}${date}-4000-8000-${date}${month}${year}${month}${date}`, mood, energy, stress }];
}

function Caffeine({ rows, at, bedtime }: { rows: Entry[]; at: number; bedtime: number | null }) {
  const had = rows.filter(({ caffeine_mg, occurred_at }) => caffeine_mg && Date.parse(occurred_at) >= at - LOOK_BACK).sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  // Es gilt der Ort des letzten Getränks.
  const course = had[0] && courseOf(had.map(({ occurred_at, caffeine_mg }) => ({ at: Date.parse(occurred_at), mg: caffeine_mg! })), at, had[0].time_zone, bedtime);
  return course ? <CaffeineCourse course={course} timeZone={had[0]!.time_zone} bedtimeKnown={bedtime !== null} /> : null;
}

/** Schwebt über der Leiste, denn was nicht gespeichert ist, muss man sehen, egal wo auf der Seite. */
function Waiting({ queue: { late, problem: stuck }, problem }: { queue: Snapshot; problem?: string }) {
  const reason =
    stuck === "offline" ? "Keine Verbindung. Lass die App offen, dann wird es gesendet, sobald es geht."
    : stuck === "outdated" ? "Die App wurde erneuert. Schreib dir auf, was du zuletzt eingetragen hast, und lade die Seite neu."
    : stuck === "signedOut" ? "Du bist nicht mehr angemeldet."
    : (stuck ?? "Es dauert länger als sonst.");
  return (
    <div className={styles.waiting} role="status">
      {late ? (
        <div>
          <Icon name="offline" />
          <p><strong>Noch nicht gespeichert</strong> {reason}</p>
          {stuck === "outdated" ? <Button look="plain" onClick={() => location.reload()}>Neu laden</Button> : stuck && stuck !== "signedOut" && <Button look="plain" onClick={wake}>Noch einmal versuchen</Button>}
        </div>
      ) : problem && <div data-bad=""><Icon name="warning" /><p>{problem}</p></div>}
    </div>
  );
}
