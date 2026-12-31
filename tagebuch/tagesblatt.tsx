"use client";

import { type ReactNode, useId, useRef } from "react";
import { Icon } from "../ui/symbole";
import { Choice, DraftInput, Line, useDraft } from "./eingabefeld";
import type { RawInput } from "./eingabe";
import { type Field, scales, stepped } from "./eintrag";
import { Mark } from "./marke";
import styles from "./seite.module.css";
import type { DayState, Item, Step } from "./tag";
import { kinds } from "./uebung";

/** Richtwerte der EU-Behörde für Lebensmittelsicherheit (EFSA, 2015) für übliche Portionen. Marken nach Packungsangabe, siehe docs/decisions.md. */
const drinks = [
  ["Kaffee", 90], ["Espresso", 80], ["Schwarztee", 50], ["Cola", 40], ["Energydrink", 80],
  ["LevlUp 8 g", 200], ["Monster 0,5 l", 160], ["Red Bull 0,25 l", 80],
  ["Kong Strong 0,33 l", 106], ["Kong Strong 0,5 l", 160], ["Effect 0,33 l", 106],
] as const;

/**
 * Übergibt eine Eingabe zum Speichern und sagt, was dagegen spricht. Ohne weitere Angaben gilt sie jetzt und für diesen Tag.
 * `fresh`: Sie gehört zu dem Tag, an dem getippt wird. Kurz nach Mitternacht kann die Seite noch den alten zeigen.
 */
export type Tell = (raw: RawInput, options?: { at?: Date; fresh?: boolean }) => string | undefined;

const typed = (value: number | null) => (value === null ? "" : String(value).replace(".", ","));

/** Alle Felder eines Tages. Jede Eingabe speichert sofort, einen Knopf dafür gibt es nicht. */
export function DaySheet({ state, fields, live, tell }: { state: DayState; fields: Field[]; /** Es ist der heutige Tag. */ live: boolean; tell: Tell }) {
  const mood = state.ratings.mood.at(-1)?.value ?? null;
  /** Alle drei Reihen erklären sich selbst: Farbe, Größe und Rand der Knöpfe sind die des Tropfens auf dem Blatt. */
  const mark = (key: (typeof scales)[number]["key"], value: number) =>
    key === "mood" ? <Mark mood={value} energy={null} stress={null} full /> : key === "energy" ? <Mark mood={mood} energy={value} stress={null} /> : <Mark mood={mood} energy={null} stress={value} full />;
  // Ein entferntes Feld bleibt an den Tagen stehen, an denen etwas darin steht.
  const shown = fields.filter(({ id, archived }) => !archived || id in state.custom);

  return (
    <>
      <div className={styles.card}>
        {scales.map(({ key, name, words }) => {
          const steps = state.ratings[key];
          const now = steps.at(-1)?.value;
          return (
            <div key={key} className={styles.scale} role="group" aria-labelledby={`${key}-name`}>
              <p className={styles.head} id={`${key}-name`}>{name} <span>{now && words[now - 1]}</span></p>
              <div className={styles.rail}>
                {words.map((word, index) => (
                  <Choice key={word} chosen={now === index + 1} label={`${index + 1}, ${word}`} onChoose={(chosen) => void tell({ kind: "rate", scale: key, value: chosen ? index + 1 : null }, { fresh: chosen })}>{mark(key, index + 1)}{index + 1}</Choice>
                ))}
              </div>
              <p className={styles.ends} aria-hidden="true"><span>{words[0]}</span><span>{words[4]}</span></p>
              {steps.length > 1 && <Trail steps={steps} words={words} />}
            </div>
          );
        })}
      </div>

      <Items title={live ? "Koffein heute" : "Koffein"} sum={state.caffeine === null ? "" : `${state.caffeine} mg`} items={state.drinks} tell={tell}>
        <div className={styles.drinks} role="group" aria-label="Koffein dazurechnen, ungefähre Werte">
          {drinks.map(([drink, amount]) => (
            <button key={drink} type="button" onClick={() => void tell({ kind: "add", what: "caffeine_mg", amount, drink }, { fresh: true })}>{drink} <span>+{amount}</span></button>
          ))}
        </div>
        <FreeCaffeine tell={tell} />
      </Items>

      <div className={styles.card}>
        <Alcohol total={state.alcohol} tell={tell} />
        {shown.map((field) => (field.type === "number" ? <NumberField key={field.id} field={field} value={state.custom[field.id] as number | undefined} tell={tell} /> : (
          <div key={field.id} className={styles.line} role="group" aria-labelledby={field.id}>
            <p id={field.id}>{field.name}</p>
            <div className={styles.either}>
              {([[true, "Ja"], [false, "Nein"]] as const).map(([value, text]) => (
                <Choice key={text} chosen={state.custom[field.id] === value} onChoose={(chosen) => void tell({ kind: "field", field: field.id, value: chosen ? value : null })}>{text}</Choice>
              ))}
            </div>
          </div>
        )))}
      </div>

      {/* Die Minuten kommen vom Timer. Hier lassen sie sich nur berichtigen. */}
      {state.exercises.length > 0 && <Items title="Atmen und Meditation" sum={`${(state.breathing ?? 0) + (state.meditation ?? 0)} Min.`} items={state.exercises} tell={tell} />}

      <Note saved={state.note ?? ""} tell={tell} />
    </>
  );
}

/** Erscheint erst, wenn sich die Stufe später am Tag geändert hat. Vertippt und gleich berichtigt zählt nicht. */
const Trail = ({ steps, words }: { steps: Step[]; words: readonly string[] }) => (
  <p className={styles.trail}>
    <Icon name="pen" />
    <span><b>Geändert</b> {steps.map(({ time, value }, index) => <span key={index}>{index > 0 && <><span aria-hidden="true"> → </span><span className={styles.spoken}>, dann </span></>}<span className={styles.clock}>{time}</span> {words[value - 1]}</span>)}</span>
  </p>
);

/** Karte mit einer Summe und allem, woraus sie besteht. */
function Items({ title, sum, items, tell, children }: { title: string; sum: string; items: Item[]; tell: Tell; children?: ReactNode }) {
  const head = useRef<HTMLDivElement>(null);
  const id = useId();
  return (
    <div className={styles.card} role="group" aria-labelledby={id}>
      <div ref={head} tabIndex={-1} className={styles.sum}><p id={id}>{title}</p><p aria-live="polite">{sum}</p></div>
      {children}
      {items.length > 0 && (
        <ul role="list" className={styles.items} aria-label={`${title}, einzeln`}>
          {items.map((item) => (
            <ItemRow key={`${item.id} ${item.what}`} item={item} tell={tell} onRemove={() => {
              tell({ kind: "amount", target: item.id, what: item.what, amount: null });
              head.current?.focus(); // Der Knopf verschwindet mit der Zeile, die Tastatur braucht eine neue Stelle.
            }} />
          ))}
        </ul>
      )}
    </div>
  );
}

const nameOf = ({ what, name }: Item) => (what === "caffeine_mg" ? (name ?? "Koffein") : kinds[what === "breathing_minutes" ? "breathing" : "meditation"]);

function ItemRow({ item, tell, onRemove }: { item: Item; tell: Tell; onRemove: () => void }) {
  const { id: target, what, amount, time } = item;
  const name = nameOf(item);
  const clock = useDraft(time, (text, at) => tell({ kind: "time", target, what, time: text }, { at }));
  const minutes = useDraft(String(amount), (text, at) => tell({ kind: "amount", target, what, amount: text || "?" }, { at }));
  return (
    <li>
      <DraftInput draft={clock} type="time" aria-label={`Uhrzeit für ${name}`} />
      <div className={styles.what}>
        <span>{name.replace(/ (?=l$|g$)/, "\u00a0")}</span>
        <div className={styles.amount}>{what === "caffeine_mg" ? `${amount} mg` : <><DraftInput draft={minutes} inputMode="numeric" aria-label={`${name} in Minuten`} /> Min.</>}</div>
      </div>
      <button type="button" aria-label={`${name} um ${time} entfernen`} onClick={onRemove}><Icon name="close" /></button>
    </li>
  );
}

function FreeCaffeine({ tell }: { tell: Tell }) {
  // Nur Leerzeichen sind keine Menge und kein Fehler.
  const draft = useDraft("", (text, at) => (text.trim() ? tell({ kind: "add", what: "caffeine_mg", amount: text, drink: null }, { at }) : undefined), { adds: true });
  return (
    <div className={styles.free}>
      <Line name="Andere Menge in mg" id="caffeine">
        <DraftInput draft={draft} id="caffeine" inputMode="numeric" placeholder="0" />
        <button type="button" className={styles.step} aria-label="Menge eintragen" onClick={draft.commit}><Icon name="more" /></button>
      </Line>
    </div>
  );
}

function Alcohol({ total, tell }: { total: number | null; tell: Tell }) {
  const draft = useDraft(typed(total), (text, at) => tell({ kind: "total", amount: text }, { at }));
  // Beim Tippen liest das Feld selbst vor, was darin steht. Nach Plus und Minus sagt es sonst niemand.
  const poured = total === null ? "" : `${typed(total)} ${total === 1 ? "Glas" : "Gläser"}`;
  const more = () => {
    draft.commit(); // Was noch im Feld steht, kommt zuerst.
    tell({ kind: "add", what: "alcohol_drinks", amount: 1, drink: null }, { fresh: true });
  };
  return (
    <Line name="Alkohol in Gläsern" id="alcohol">
      <button type="button" className={styles.step} aria-label="Ein Glas weniger" onClick={() => draft.step((text) => stepped(text, -1))}><Icon name="minus" /></button>
      <DraftInput draft={draft} id="alcohol" inputMode="decimal" placeholder="0" />
      <button type="button" className={styles.step} aria-label="Ein Glas mehr" onClick={more}><Icon name="more" /></button>
      <span className={styles.spoken} aria-live="polite">{poured}</span>
    </Line>
  );
}

function NumberField({ field, value, tell }: { field: Field; value: number | undefined; tell: Tell }) {
  const draft = useDraft(typed(value ?? null), (text, at) => tell({ kind: "field", field: field.id, value: text }, { at }));
  return <Line name={field.name} id={field.id}><DraftInput draft={draft} id={field.id} inputMode="decimal" placeholder="0" /></Line>;
}

/** So lange nach dem letzten Zeichen speichert die Notiz, auch wenn das Feld noch offen ist. */
const PAUSE = 800;

function Note({ saved, tell }: { saved: string; tell: Tell }) {
  const { props, error } = useDraft<HTMLTextAreaElement>(saved, (text, at) => tell({ kind: "note", text }, { at }), { pause: PAUSE });
  return (
    <div className={`${styles.card} ${styles.noted}`}>
      <label htmlFor="note">Notiz</label>
      <textarea id="note" rows={4} placeholder="Was war los?" {...props} aria-invalid={error ? true : undefined} aria-describedby={error && "note-problem"} />
      {error && <p id="note-problem" role="alert" className={styles.problem}>{error}</p>}
    </div>
  );
}
