"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import { Notice } from "../ui/bausteine";
import { Button } from "../ui/knopf";
import { lookUp } from "./aktionen";
import type { Target } from "./eintragen";
import styles from "./ernaehrung.module.css";
import type { Pack } from "./einheiten";
import { dayName, useDay, zone } from "./gemeinsam";
import { AmountFields, useAmount } from "./menge-wahl";
import type { Nutrients } from "./naehrwerte";
import { type DayTotal, type Shares, macroShares } from "./protokoll";
import { logFood, logFound } from "./protokoll-aktionen";
import { format } from "./summe";

type Shown = Pick<Nutrients, "kcal" | "protein" | "fat" | "carbohydrates">;
/** Ein Treffer. `key` ist je nach Quelle der BLS-Code, der Barcode oder die Kennung des früheren Eintrags oder eigenen Produkts. Bei `rough` lädt das Blatt die genauen Werte nach. */
export type Choice = { source: "base" | "brand" | "log" | "own"; key: string; name: string; detail: string; unit: "g" | "ml"; nutrients: Shown; amount: number; pack?: Pack; rough?: boolean };

/** Wie sich Eiweiß, Fett und Kohlenhydrate verteilen. Die Zahlen stehen darunter, deshalb wird der Streifen nicht vorgelesen. */
const Split = ({ shares }: { shares: Shares | null }) => shares && (
  <div className={styles.split} aria-hidden="true">
    <i data-look="protein" style={{ flexGrow: shares.protein }} /><i data-look="fat" style={{ flexGrow: shares.fat }} /><i data-look="carbs" style={{ flexGrow: shares.carbohydrates }} />
  </div>
);

/** Eiweiß, Fett und Kohlenhydrate als Streifen und in Zahlen. Fehlt eine Angabe, ist die Summe nur eine Untergrenze. */
export const Macros = ({ shares, amounts }: { shares: Shares | null; amounts: Record<keyof Shares, DayTotal> }) => (
  <>
    <Split shares={shares} />
    <div className={styles.totals}>
      {([["protein", "Eiweiß", amounts.protein], ["fat", "Fett", amounts.fat], ["carbs", "Kohlenhydrate", amounts.carbohydrates]] as const).map(([look, name, { value, missing }]) => (
        <div key={look} className={styles.total} data-look={look} role="group" aria-label={name}>
          <span className={styles.totalName}>{name}</span>
          <span className={styles.totalValue}>{value === null ? "keine Angabe" : <>{missing > 0 && <small>mindestens </small>}<strong>{format(value, 1)}</strong><small> g</small></>}</span>
        </div>
      ))}
    </div>
  </>
);

/** Menge zu einem Treffer wählen und eintragen. */
export function Portion({ pick, meal, tag, first, attempt, onDone }: { pick: Choice; onDone: (text: string) => void } & Target) {
  const { day } = useDay(tag, first);
  const form = useRef<HTMLFormElement>(null);
  const [exact, setExact] = useState<{ nutrients: Shown; unit: "g" | "ml"; pack?: Pack }>();
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [pending, start] = useTransition();

  // Die Trefferliste kennt nur grobe Werte. Eingetragen werden die des Produkts, also stehen sie auch hier.
  useEffect(() => {
    if (!pick.rough) return;
    let gone = false;
    lookUp(pick.key).then((answer) => {
      if (!gone && answer.kind === "found") setExact({ pack: answer.food.pack, nutrients: answer.food.nutrients, unit: answer.source === "own" ? answer.unit : answer.food.basis.startsWith("je 100 ml") ? "ml" : "g" });
    }, unstable_rethrow);
    return () => void (gone = true);
  }, [pick.rough, pick.key]);

  const { nutrients, unit } = exact ?? pick;
  const state = useAmount({ name: pick.name, unit, code: pick.source === "base" ? pick.key : undefined, pack: exact?.pack ?? pick.pack, kcal: nutrients.kcal }, { amount: pick.amount, start: pick.source === "log" ? "again" : "new" });
  const { checked, weight, grams } = state;
  const share = (value: number | null) => (value === null ? null : (value * weight) / 100);
  const known = (value: number | null) => ({ value: share(value), missing: 0 });
  const kcal = share(nutrients.kcal);

  const submit = () => {
    setFailed(undefined);
    setError(state.problem);
    if ("error" in checked) return;
    const entry = attempt.idFor(`${pick.source} ${pick.key} ${checked.amount} ${day} ${meal}`);
    start(async () => {
      const problem = await send(() => (pick.source === "own" ? logFood(entry, pick.key, grams, zone(), day, meal) : logFound(entry, pick.source, pick.key, grams, zone(), day, meal)));
      if (problem) return setFailed(problem);
      attempt.finish();
      onDone(`${state.words(pick.name)} eingetragen.`);
      form.current?.closest("dialog")?.close();
    });
  };

  return (
    <form ref={form} className={styles.portion} noValidate onSubmit={(event) => {
      event.preventDefault();
      if (!pending) submit();
    }}>
      <div className={styles.card}>
        <p className={styles.energy} role="group" aria-label="Energie">{kcal === null ? "kcal: keine Angabe" : <><strong>{format(kcal)}</strong> kcal</>}</p>
        <Macros shares={macroShares(nutrients)} amounts={{ protein: known(nutrients.protein), fat: known(nutrients.fat), carbohydrates: known(nutrients.carbohydrates) }} />
      </div>
      <div className={styles.card}>
        <AmountFields state={state} error={error && state.problem} most={Math.max(500, pick.amount)} />
      </div>
      {failed && <Notice tone="bad">{failed}</Notice>}
      <div className={styles.confirm}><Button look="primary" type="submit" pending={pending}>Eintragen</Button></div>
    </form>
  );
}

/** Menge zu einem eigenen Produkt. */
export function LogFood({ food, name, unit, meal, tag, first, attempt }: { food: string; name: string; unit: "g" | "ml" } & Target) {
  const { today, day } = useDay(tag, first);
  const state = useAmount({ name, unit }, { start: "new" });
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [pending, start] = useTransition();
  const label = dayName(day, today);

  const submit = () => {
    setDone(undefined);
    const { checked, grams } = state;
    setError(state.problem);
    if ("error" in checked) return;
    const entry = attempt.idFor(`own ${food} ${checked.amount} ${day} ${meal}`);
    start(async () => {
      const problem = await send(() => logFood(entry, food, grams, zone(), day, meal));
      if (problem) return setError(problem);
      setDone(`${state.words(name)} eingetragen.`);
      attempt.finish();
      state.reset();
    });
  };
  return (
    <div className={styles.block}>
      <form className={styles.form} noValidate onSubmit={(event) => {
        event.preventDefault();
        if (!pending) submit();
      }}>
        <AmountFields state={state} error={error} />
        {day !== today && <p className={styles.hint}>{`Für ${label === "Gestern" ? "gestern" : label}.`}</p>}
        <Button type="submit" pending={pending}>Eintragen</Button>
      </form>
      {done && <Notice tone="good">{done}</Notice>}
    </div>
  );
}
