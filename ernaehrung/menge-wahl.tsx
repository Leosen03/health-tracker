"use client";

import { useId, useState } from "react";
import { Button } from "../ui/knopf";
import { type Measure, type Pack, countIn, countWords, measuresFor, parseCount, weightOf } from "./einheiten";
import styles from "./ernaehrung.module.css";
import { parseAmount } from "./protokoll";
import { format } from "./summe";
import { NumberLine } from "./zeile";

type Measured = { name: string; unit: "g" | "ml"; code?: string; pack?: Pack; kcal?: number | null };
/**
 * Womit es losgeht. `new`: eine Einheit, wenn sie zum Produkt gehört, sonst die Menge in g oder ml.
 * `again`: wie beim letzten Mal, also Einheiten, wenn die Menge genau passt. `grams`: so wie gespeichert.
 */
type Start = "new" | "again" | "grams";

const typed = (value: number) => String(value).replace(".", ",");

/** Menge in g oder ml oder in Einheiten wie Scheiben und Dosen. `grams` ist immer der Text, der gespeichert wird. */
export function useAmount({ name, unit, code, pack, kcal }: Measured, { amount, start, onGrams }: { amount?: number; start: Start; onGrams?: (grams: string) => void }) {
  const { measures, sure } = measuresFor({ name, unit, code, pack, kcal });
  const [own, setOwn] = useState<{ key: string; text: string; touched: boolean }>();

  const usual = (): { key: string; text: string } => {
    const first = measures[0]!;
    const count = start === "again" && sure && amount !== undefined ? countIn(amount, first) : null;
    if (start === "new" && sure) return { key: first.key, text: "1" };
    return count ? { key: first.key, text: typed(count) } : { key: unit, text: amount === undefined ? "" : typed(amount) };
  };
  const { key, text } = own && (own.key === unit || own.key === "g" || own.key === "ml" || measures.some((one) => one.key === own.key)) ? own : usual();
  const measure = measures.find((one) => one.key === key);
  const count = measure ? parseCount(text) : null;
  const toGrams = (value: string, by?: Measure | null) => {
    if (!by) return value;
    const number = parseCount(value);
    return number === null ? "" : typed(weightOf(number, by));
  };
  const grams = toGrams(text, measure);
  const checked = parseAmount(grams);
  const weight = "error" in checked ? 0 : checked.amount;

  const change = (next: string, touched = true, by: Measure | null = measure ?? null) => {
    setOwn({ key: by?.key ?? unit, text: next, touched });
    onGrams?.(toGrams(next, by));
  };
  const choose = (next: string) => {
    const by = measures.find((one) => one.key === next);
    const touched = own?.touched ?? false;
    if (!by) return change(weight ? typed(weight) : "", touched, null);
    change(typed(weight && (touched || start !== "new") ? Math.max(0.5, Math.round((weight * 2) / by.amount) / 2) : 1), touched, by);
  };
  return {
    unit, measures, measure, text, count, grams, checked, weight, change, choose,
    /** Was nicht stimmt, in der gewählten Einheit gesagt. */
    problem: "error" in checked ? (measure ? `Gib eine Anzahl ein, zusammen höchstens 5000 ${unit}.` : checked.error) : undefined,
    /** „2 Scheiben „Gouda“ (50 g)“ oder „50 g „Gouda““. */
    words: (food: string) => (measure && count ? `${countWords(count, measure)} „${food}“ (${format(weight, 1)} ${unit})` : `${format(weight, 1)} ${unit} „${food}“`),
    reset: () => setOwn(undefined),
  };
}

/** Auswahl der Einheit und das Feld dazu. Beim Zählen gibt es Plus und Minus, bei g und ml auf Wunsch einen Regler bis `most`. */
export function AmountFields({ state, error, most, readOnly }: { state: ReturnType<typeof useAmount>; error?: string; most?: number; readOnly?: boolean }) {
  const id = useId();
  const { unit, measures, measure, text, count, weight, change, choose } = state;
  const step = (next: number) => !readOnly && change(typed(next));
  return (
    <div className={styles.amount}>
      <div className={styles.units} role="radiogroup" aria-label="Einheit">
        {[...measures.map(({ key, one }) => [key, one] as const), [unit, unit === "g" ? "Gramm" : "Milliliter"] as const].map(([key, name]) => (
          <label key={key}><input type="radio" name={id} value={key} disabled={readOnly} checked={key === (measure?.key ?? unit)} onChange={() => choose(key)} /><span>{name}</span></label>
        ))}
      </div>
      <NumberLine label={measure ? `Anzahl ${measure.many}` : `Menge in ${unit}`} value={text} error={error} inputMode="decimal" readOnly={readOnly} onChange={(event) => change(event.target.value)}>
        {measure && (
          <span className={styles.steps}>
            <Button icon="minus" aria-label="Weniger" disabled={!count || count <= 0.5} onClick={() => step(count! <= 1 ? 0.5 : Math.ceil(count!) - 1)} />
            <Button icon="add" aria-label="Mehr" onClick={() => step(Math.floor(count ?? 0) + 1)} />
          </span>
        )}
      </NumberLine>
      {measure
        ? <p className={styles.size}>1 {measure.one} {measure.exact ? "hat laut Packung" : "sind etwa"} {format(measure.amount, 1)}{"\u00a0"}{unit}{weight > 0 && count !== 1 && <>, zusammen <strong>{format(weight, 1)}{"\u00a0"}{unit}</strong></>}.</p>
        : most !== undefined && (
          <input className={styles.slider} type="range" aria-label="Menge mit dem Regler" aria-valuetext={`${format(weight, 1)} ${unit}`} min={0} max={most} step={5} value={weight}
            onChange={(event) => change(event.target.value === "0" ? "5" : event.target.value)} />
        )}
    </div>
  );
}
