"use client";

import { useRef, useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import { Field, Notice } from "../ui/bausteine";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import styles from "./ernaehrung.module.css";
import { parseAmount, portion } from "./protokoll";
import { changeAmount, deleteLog } from "./protokoll-aktionen";
import type { LogEntry } from "./protokoll-daten";
import { deleteRecipeLog } from "./rezept-aktionen";
import { type RecipeGroup, byRecipe, countText, kcalText, totalsOf } from "./rezept";
import { format } from "./summe";

const typed = (value: number) => String(value).replace(".", ",");
const sure = (name: string) => window.confirm(`„${name}“ löschen? Das lässt sich nicht rückgängig machen.`);

/** Einträge zum Aufklappen, Ändern und Löschen. Ein eingetragenes Rezept ist eine Zeile. */
export function Entries({ label, entries, onDeleted }: { label: string; entries: LogEntry[]; onDeleted: (name: string) => void }) {
  const [open, setOpen] = useState<string>();
  return (
    <ul role="list" className={styles.entries} aria-label={label}>
      {byRecipe(entries).map((item) => "entries" in item
        ? <RecipeEntry key={item.recipeLog} group={item} open={open === item.recipeLog} onToggle={(now) => setOpen(now ? item.recipeLog : undefined)} onDeleted={onDeleted} />
        : <EntryRow key={item.id} entry={item} open={open === item.id} onToggle={(now) => setOpen(now ? item.id : undefined)} onDeleted={() => onDeleted(item.name)} />)}
    </ul>
  );
}

function EntryRow({ entry, open, onToggle, onDeleted }: { entry: LogEntry; open: boolean; onToggle: (open: boolean) => void; onDeleted: () => void }) {
  const { id, name, amount, unit, water, nutrients } = entry;
  const kcal = portion(nutrients, amount).kcal;
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const toggle = useRef<HTMLButtonElement>(null);

  const save = () => {
    const checked = parseAmount(draft);
    if ("error" in checked) return setError(checked.error);
    start(async () => {
      const problem = await send(() => changeAmount(id, draft));
      setError(problem);
      if (problem) return;
      onToggle(false);
      toggle.current?.focus();
    });
  };
  const remove = () => {
    if (!sure(name)) return;
    start(async () => {
      const problem = await send(() => deleteLog(id));
      if (problem) setError(problem);
      else onDeleted();
    });
  };

  return (
    <li>
      <button ref={toggle} type="button" className={styles.entry} aria-expanded={open} onClick={() => {
        setDraft(typed(amount));
        setError(undefined);
        onToggle(!open);
      }}>
        <span className={styles.entryText}><span className={styles.entryName}>{name}</span><span className={styles.entryDetail}>{format(amount, 1)} {unit}</span></span>
        {!water && <span className={styles.entryValue}>{kcal === null ? "kcal: keine Angabe" : `${format(kcal)} kcal`}</span>}
        <Icon name="next" className={styles.chevron} />
      </button>
      {open && (
        <form className={styles.entryForm} noValidate onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}>
          <Field label={`Menge in ${unit}`} value={draft} error={error} inputMode="decimal" autoComplete="off" onChange={(event) => setDraft(event.target.value)} />
          <div className={styles.buttons}>
            <Button type="submit" pending={pending}>Speichern</Button>
            <Button look="danger" onClick={() => !pending && remove()}>Löschen</Button>
          </div>
        </form>
      )}
    </li>
  );
}

/** Ein eingetragenes Rezept als eine Zeile. Aufgeklappt stehen die Zutaten darin wie einzelne Einträge. */
function RecipeEntry({ group, open, onToggle, onDeleted }: { group: RecipeGroup<LogEntry>; open: boolean; onToggle: (open: boolean) => void; onDeleted: (name: string) => void }) {
  const { recipeLog, name, entries } = group;
  const [inner, setInner] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [pending, start] = useTransition();
  const remove = () => {
    if (!sure(name)) return;
    setProblem(undefined);
    start(async () => {
      const failed = await send(() => deleteRecipeLog(recipeLog));
      if (failed) setProblem(failed);
      else onDeleted(name);
    });
  };
  return (
    <li>
      <button type="button" className={styles.entry} aria-expanded={open} onClick={() => {
        setProblem(undefined);
        onToggle(!open);
      }}>
        <span className={styles.entryText}><span className={styles.entryName}>{name}</span><span className={styles.entryDetail}>{countText(entries.length)}</span></span>
        <span className={styles.entryValue}>{kcalText(totalsOf(entries).kcal)}</span>
        <Icon name="next" className={styles.chevron} />
      </button>
      {open && (
        <div className={styles.entryForm}>
          <ul role="list" className={styles.ingredients} aria-label={`Zutaten von ${name}`}>
            {entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} open={inner === entry.id} onToggle={(now) => setInner(now ? entry.id : undefined)} onDeleted={() => onDeleted(entry.name)} />
            ))}
          </ul>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <div className={styles.buttons}>
            <Button look="danger" pending={pending} onClick={remove}>Alles löschen</Button>
          </div>
        </div>
      )}
    </li>
  );
}
