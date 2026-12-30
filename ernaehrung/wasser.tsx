"use client";

import { useRef, useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import { WhenReady } from "../tagebuch/bereit";
import { Notice } from "../ui/bausteine";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import { Entries } from "./eintraege";
import styles from "./ernaehrung.module.css";
import { useAttempt, zone } from "./gemeinsam";
import { GLASS, glassesOf, lessWater } from "./kalorientracker";
import { compare, parseAmount } from "./protokoll";
import { changeAmount, deleteLog, logWater } from "./protokoll-aktionen";
import type { LogEntry } from "./protokoll-daten";
import { Ring } from "./ring";
import { format } from "./summe";
import { NumberLine } from "./zeile";

/** Liter mit zwei Stellen, bei krummen Mengen so genau, wie sie eingetippt wurden. */
const liters = (ml: number) => (ml / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Der Pegel im Glas zeigt wie der Ring den Anteil am Ziel. */
function Glass({ share }: { share: number }) {
  const top = 76 - 60 * Math.min(share, 1);
  return (
    <svg className={styles.glass} viewBox="0 0 64 84" aria-hidden="true">
      {share > 0 && <path d={`M${13.4 - (5.6 * (78 - top)) / 72} ${top}L14 78H50L${50.6 + (5.6 * (78 - top)) / 72} ${top}z`} />}
      <path d="M6 6L13 78a3 3 0 0 0 3 3h32a3 3 0 0 0 3-3L58 6" />
    </svg>
  );
}

export function Water({ day, entries, goal }: { day: string; entries: LogEntry[]; goal: number | null }) {
  const attempt = useAttempt(entries);
  const heading = useRef<HTMLHeadingElement>(null);
  const [amount, setAmount] = useState("");
  const [open, setOpen] = useState<"own" | "list">();
  const [which, setWhich] = useState<string>();
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [done, setDone] = useState<string>();
  const [pending, start] = useTransition();

  // In Zehnteln, so wie die Tabelle die Menge speichert. Das addiert sich ohne Rundungsfehler.
  const drunk = entries.reduce((sum, item) => sum + Math.round(item.amount * 10), 0) / 10;
  const share = compare(drunk, goal)?.share ?? null;
  const glasses = glassesOf(drunk, goal);
  const less = lessWater(entries);

  const run = (key: string, words: string, action: () => ReturnType<typeof logWater>, then?: () => void) => {
    // Erst leeren: Ein Screenreader liest dieselbe Meldung sonst kein zweites Mal vor.
    setDone(undefined);
    setFailed(undefined);
    setError(undefined);
    setWhich(key);
    start(async () => {
      const problem = await send(action);
      if (problem) return setFailed(problem);
      setDone(words);
      then?.();
    });
  };
  const add = (key: string, ml: string) => {
    if (pending) return;
    const checked = parseAmount(ml);
    if ("error" in checked) {
      setDone(undefined);
      setFailed(undefined);
      return setError(checked.error);
    }
    const id = attempt.idFor(`${checked.amount} ${day}`);
    run(key, `${format(checked.amount, 1)} ml Wasser eingetragen.`, () => logWater(id, ml, zone(), day), () => {
      attempt.finish();
      if (key === "own") setAmount("");
    });
  };
  const remove = () => {
    if (pending || !less) return;
    const { id, rest } = less;
    run("less", `${GLASS} ml Wasser entfernt.`, () => (rest === null ? deleteLog(id) : changeAmount(id, String(rest).replace(".", ","))));
  };
  const toggle = (part: "own" | "list") => setOpen(open === part ? undefined : part);

  return (
    <div className={styles.water}>
      <h3 ref={heading} tabIndex={-1}>Wasserzähler</h3>
      <div className={styles.waterCard}>
        <div role="group" aria-label="Wasser" className={styles.drunk}>
          <div {...(share === null ? {} : { role: "meter", "aria-label": "Wasser", "aria-valuemin": 0, "aria-valuemax": goal!, "aria-valuenow": Math.min(drunk, goal!), "aria-valuetext": `${liters(drunk)} von ${liters(goal!)} Litern` })}>
            <Ring share={share} width={14} look="water">{share === null ? <Icon name="drop" /> : <span>{format(share * 100)} %</span>}</Ring>
          </div>
          <p><strong>{liters(drunk)} L</strong>{goal !== null && <span> / {liters(goal)} L</span>}</p>
          <p className={styles.hint}>
            {glasses.goal === null
              ? `${glasses.full} ${glasses.full === 1 ? "Glas" : "Gläser"} zu ${GLASS} ml. Noch kein Wasserziel.`
              : `${glasses.full} von ${glasses.goal} ${glasses.goal === 1 ? "Glas" : "Gläsern"} zu ${GLASS} ml getrunken`}
          </p>
        </div>
        {/* Bis die Antwort da ist, sind alle Knöpfe gesperrt: Ein zweiter Eintrag bekäme sonst dieselbe Kennung. */}
        <WhenReady>
          <div className={styles.counter}>
            <button type="button" aria-label="Ein Glas weniger" aria-disabled={pending || !less} onClick={remove}><Icon name="minus" /></button>
            <Glass share={share ?? 0} />
            <button type="button" aria-label="Ein Glas mehr" aria-disabled={pending} onClick={() => add("glass", String(GLASS))}><Icon name="add" /></button>
          </div>
          <div className={styles.pills}>
            <Button pending={pending && which === "500"} aria-disabled={pending} onClick={() => add("500", "500")}>500 ml</Button>
            <Button aria-expanded={open === "own"} onClick={() => toggle("own")}>Andere Menge</Button>
            {entries.length > 0 && <Button aria-expanded={open === "list"} onClick={() => toggle("list")}>{entries.length} {entries.length === 1 ? "Eintrag" : "Einträge"}</Button>}
          </div>
          {open === "own" && (
            <form noValidate onSubmit={(event) => {
              event.preventDefault();
              add("own", amount);
            }}>
              <NumberLine label="Eigene Menge in ml" value={amount} error={error} inputMode="decimal" onChange={(event) => setAmount(event.target.value)}>
                <Button type="submit" pending={pending && which === "own"} aria-disabled={pending}>Eintragen</Button>
              </NumberLine>
            </form>
          )}
        </WhenReady>
        {failed && <Notice tone="bad">{failed}</Notice>}
        {done && <Notice tone="good">{done}</Notice>}
        {open === "list" && entries.length > 0 && (
          <Entries label="Getrunken" entries={entries} onDeleted={(name) => {
            setFailed(undefined);
            setDone(`„${name}“ gelöscht.`);
            // Der Eintrag verschwindet, der Fokus bleibt in der Nähe.
            heading.current?.focus();
          }} />
        )}
      </div>
    </div>
  );
}
