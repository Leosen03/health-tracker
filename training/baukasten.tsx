"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import { Actions, Button, Field, Notice, Section } from "../ui/bausteine";
import { Choices } from "../ui/auswahl";
import { Sheet } from "../ui/blatt";
import { Icon } from "../ui/symbole";
import { deletePlan, savePlan } from "./aktionen";
import { OwnForm } from "./eigene-formular";
import { Body as BodyFigure } from "./figur";
import { useRemembered } from "./gemerkt";
import { planLoad, topMuscles } from "./last";
import { type Muscle, muscleKeys, muscles } from "./muskeln";
import { useCatalog, useNames } from "./namen";
import { MAX_DAYS, MAX_ITEMS, NAME, type Plan, type PlanDay, addItem, limits, parseDraft, parsePlan } from "./plaene";
import { type PlanItem, WORKOUT, amountText, minutesOf, partsOf, planHref, programs } from "./programme";
import styles from "./training.module.css";
import { type Exercise, equipment, exerciseOf, findExercises } from "./uebungen";

const time = (seconds: number) => (seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} Min.` : seconds > 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} Min.` : `${seconds} Sek.`);
const blank = (count: number): PlanDay => ({ name: `Tag ${count}`, items: [] });

/** Eine Zahl mit Minus und Plus. */
function Count({ label, value, range: [low, high], step = 1, show = String, onChange }: { label: string; value: number; range: readonly [number, number]; step?: number; show?: (value: number) => string; onChange: (value: number) => void }) {
  return (
    <div className={styles.amounts} role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" aria-label={`${label}: weniger`} aria-disabled={value <= low} onClick={() => onChange(Math.max(value - step, low))}><Icon name="minus" /></button>
      <output>{show(value)}</output>
      <button type="button" aria-label={`${label}: mehr`} aria-disabled={value >= high} onClick={() => onChange(Math.min(value + step, high))}><Icon name="more" /></button>
    </div>
  );
}

/** Sätze, Bereich und Pause einer Übung. Alles wirkt sofort. */
function ItemSheet({ item, exercise, index, onChange, onRemove }: { item: PlanItem; exercise: Exercise; index: number; onChange: (item: PlanItem) => void; onRemove: () => void }) {
  const { timed, group, sides } = exercise;
  const range = timed ? limits.seconds : limits.reps;
  const step = group === "cardio" || item.to >= 300 ? 60 : timed ? 5 : 1;
  const show = timed ? time : String;
  const side = sides ? " je Seite" : "";
  return (
    <Sheet
      label={exercise.name} title={exercise.name} rowClass={styles.item}
      row={<><span className={styles.number} aria-hidden="true">{index + 1}</span><span className={styles.stepText}><span className={styles.stepName}>{exercise.name}</span><span className={styles.stepAmount}>{amountText(item, exercise)}</span></span><Icon name="pen" className={styles.next} /></>}
    >
      <div className={styles.counts}>
        <Count label="Sätze" value={item.sets} range={limits.sets} onChange={(sets) => onChange({ ...item, sets })} />
        {group
          ? <Count label={`Dauer${side}`} value={item.to} range={range} step={step} show={show} onChange={(to) => onChange({ ...item, from: to, to })} />
          : (
            <>
              <Count label={`${timed ? "Zeit" : "Wiederholungen"} von${side}`} value={item.from} range={range} step={step} show={show} onChange={(from) => onChange({ ...item, from, to: Math.max(from, item.to) })} />
              <Count label={`${timed ? "Zeit" : "Wiederholungen"} bis${side}`} value={item.to} range={range} step={step} show={show} onChange={(to) => onChange({ ...item, to, from: Math.min(to, item.from) })} />
            </>
          )}
        <Count label="Pause" value={item.rest} range={limits.rest} step={15} show={(rest) => (rest ? time(rest) : "Keine")} onChange={(rest) => onChange({ ...item, rest })} />
        <Actions>
          <Button look="danger" onClick={onRemove}>Aus dem Training nehmen</Button>
        </Actions>
      </div>
    </Sheet>
  );
}

/** Suche nach Name, Muskel und Gerät. Das Blatt bleibt offen, damit man mehrere Übungen nacheinander wählen kann. */
function Picker({ used, onAdd }: { used: string[]; onAdd: (exercise: string) => void }) {
  const [text, setText] = useState("");
  const [muscle, setMuscle] = useState<Muscle | "">("");
  const [bodyOnly, setBodyOnly] = useState(false);
  const [added, setAdded] = useState<string>();
  const [making, setMaking] = useState(false);
  const found = findExercises(useCatalog(), { text, muscles: muscle ? [muscle] : [], bodyOnly });
  const full = used.length >= MAX_ITEMS;
  if (making) return <OwnForm text={found.length ? "" : text} onCancel={() => setMaking(false)} onDone={(key, name) => { onAdd(key); setAdded(name); setText(""); setMaking(false); }} />;
  return (
    <div className={styles.picker}>
      <div className={styles.filter}>
        <input type="search" aria-label="Übung suchen" placeholder="Übung suchen" autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} />
        <select aria-label="Muskel" value={muscle} onChange={(event) => setMuscle(event.target.value as Muscle | "")}>
          <option value="">Alle Muskeln</option>
          {muscleKeys.map((key) => <option key={key} value={key}>{muscles[key]}</option>)}
        </select>
        <label className={styles.only}><input type="checkbox" checked={bodyOnly} onChange={(event) => setBodyOnly(event.target.checked)} />Ohne Geräte</label>
      </div>
      <p className={styles.found} role="status">{full ? `Mehr als ${MAX_ITEMS} Übungen passen nicht in ein Training.` : added ? `${added} ist drin.` : found.length === 1 ? "1 Übung" : `${found.length} Übungen`}</p>
      {!full && <Actions><Button icon="add" onClick={() => setMaking(true)}>Eigene Übung anlegen</Button></Actions>}
      <ul role="list" aria-label="Übungen zum Hinzufügen" className={styles.steps}>
        {found.map(({ key, name, equipment: tool, main }) => {
          const inside = used.includes(key);
          return (
            <li key={key}>
              <button type="button" className={styles.item} aria-disabled={inside || full} onClick={() => { if (inside || full) return; onAdd(key); setAdded(name); }}>
                <span className={styles.stepText}><span className={styles.stepName}>{name}</span><span className={styles.stepAmount}>{inside ? "Schon im Training" : `${equipment[tool]}, ${main.map((one) => muscles[one]).join(", ")}`}</span></span>
                <Icon name={inside ? "tick" : "add"} className={styles.next} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Eigenen Plan bauen oder ändern. Bis zum Speichern liegt der Entwurf auf dem Gerät und übersteht Neuladen. */
export function PlanForm({ person, plan }: { person: string; plan: Plan | null }) {
  const router = useRouter();
  const nameOf = useNames();
  const [fresh] = useState((): Plan => plan ?? { id: crypto.randomUUID(), name: "", days: [blank(1)] });
  const [draft, remember] = useRemembered(`entwurf-${plan?.id ?? "neu"}`, person, parseDraft);
  const [shown, setShown] = useState(0);
  // Eigener Zustand statt Knöpfe im Blatt: Beim Umsortieren versetzt React die Zeile, ein offenes Blatt darin ginge kaputt.
  const [sorting, setSorting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [pending, start] = useTransition();
  if (draft === undefined) return <div className={styles.waiting} />;

  const now = draft ?? fresh;
  const at = Math.min(shown, now.days.length - 1);
  const day = now.days[at]!;
  const { work, sets } = partsOf(day.items);
  const load = planLoad(day.items);
  const change = (next: Partial<Plan>) => remember({ ...now, ...next });
  const changeDay = (next: Partial<PlanDay>) => change({ days: now.days.with(at, { ...day, ...next }) });
  const move = (index: number, by: 1 | -1) => day.items[index + by] && changeDay({ items: day.items.with(index, day.items[index + by]!).with(index + by, day.items[index]!) });
  /** Eine eigene Übung kommt erst nach dem Speichern an. Bis dahin kann sich der Entwurf geändert haben, deshalb zählt der von jetzt. */
  const add = (exercise: string) => remember((stored) => {
    const plan = stored ?? fresh;
    const target = plan.days[at];
    if (!target || target.items.length >= MAX_ITEMS || target.items.some((item) => item.exercise === exercise)) return stored;
    return { ...plan, days: plan.days.with(at, { ...target, items: addItem(target.items, exercise) }) };
  });
  const empty = now.days.every(({ items }) => !items.length);

  const save = () => {
    const checked = parsePlan(now);
    if ("error" in checked) {
      if (checked.day !== undefined) setShown(checked.day);
      return setProblem(checked.error);
    }
    start(async () => {
      const failed = await send(() => savePlan(checked.plan));
      setProblem(failed);
      if (failed) return;
      remember(null);
      router.push(planHref(now.id));
    });
  };
  const remove = () => {
    if (!window.confirm(`„${plan!.name}“ endgültig löschen? Deine gespeicherten Trainings bleiben.`)) return;
    start(async () => {
      const failed = await send(() => deletePlan(plan!.id));
      setProblem(failed);
      if (failed) return;
      remember(null);
      router.push(WORKOUT);
    });
  };

  return (
    <>
      {draft && <div className={styles.open}><p>Noch nicht gespeichert. Der Entwurf bleibt auf diesem Gerät.</p><Button look="plain" onClick={() => { remember(null); setProblem(undefined); }}>Verwerfen</Button></div>}
      <div className={styles.form}>
        <Field label="Name des Plans" name="plan" autoComplete="off" maxLength={NAME} placeholder="Zum Beispiel Mein Split" value={now.name} onChange={(event) => change({ name: event.target.value })} />
        {!plan && empty && (
          <div>
            <p className={styles.lead}>Leer anfangen oder ein fertiges Programm kopieren und ändern:</p>
            <Actions>{programs.map(({ key, name, days }) => <Button key={key} icon="copy" onClick={() => change({ name: now.name || `Mein ${name}-Plan`, days: days.map(({ name, items }) => ({ name, items })) })}>{name}</Button>)}</Actions>
          </div>
        )}
        <div>
          <Choices legend="Trainings" name="tag" options={now.days.map(({ name }, index) => ({ value: index, label: name.trim() || `Training ${index + 1}` }))} chosen={at} onChoose={setShown} />
          {now.days.length < MAX_DAYS && <Actions><Button icon="add" onClick={() => { change({ days: [...now.days, blank(now.days.length + 1)] }); setShown(now.days.length); }}>Training hinzufügen</Button></Actions>}
        </div>
        <Field key={at} label="Name dieses Trainings" name="training" autoComplete="off" maxLength={NAME} value={day.name} onChange={(event) => changeDay({ name: event.target.value })} />
      </div>

      <section className={styles.stage} aria-label="Muskeln in diesem Training">
        <div className={styles.figure}><BodyFigure load={load} /></div>
        <p className={styles.hint} aria-live="polite">{day.items.length ? <>{work.length} {work.length === 1 ? "Kraftübung" : "Kraftübungen"}, {sets} {sets === 1 ? "Satz" : "Sätze"}<br />Etwa {Math.max(minutesOf(day.items), 5)} Minuten<br />{topMuscles(load, 3).map((muscle) => muscles[muscle]).join(", ")}</> : "Füge eine Übung hinzu, dann glühen ihre Muskeln."}</p>
      </section>

      <Section title="Übungen">
        {day.items.length > 0 && (
          <ol role="list" aria-label="Übungen im Training" className={styles.steps}>
            {day.items.map((item, index) => {
              const exercise = { ...exerciseOf(item.exercise)!, name: nameOf(item.exercise) };
              if (sorting) return (
                <li key={item.exercise} className={styles.sort}>
                  <span className={styles.stepName}>{exercise.name}</span>
                  <button type="button" aria-label={`${exercise.name}: früher`} aria-disabled={index === 0} onClick={() => move(index, -1)}><Icon name="up" /></button>
                  <button type="button" aria-label={`${exercise.name}: später`} aria-disabled={index === day.items.length - 1} onClick={() => move(index, 1)}><Icon name="down" /></button>
                </li>
              );
              return <li key={item.exercise}><ItemSheet item={item} exercise={exercise} index={index} onChange={(next) => changeDay({ items: day.items.with(index, next) })} onRemove={() => changeDay({ items: day.items.toSpliced(index, 1) })} /></li>;
            })}
          </ol>
        )}
        <Actions>
          <Sheet icon="add" label="Übung hinzufügen" title="Übung hinzufügen"><Picker used={day.items.map(({ exercise }) => exercise)} onAdd={add} /></Sheet>
          {day.items.length > 1 && <Button onClick={() => setSorting(!sorting)}>{sorting ? "Fertig sortiert" : "Reihenfolge ändern"}</Button>}
          {now.days.length > 1 && <Button look="plain" onClick={() => { if (day.items.length && !window.confirm(`„${day.name}“ aus dem Plan nehmen?`)) return; change({ days: now.days.toSpliced(at, 1) }); setShown(Math.max(at - 1, 0)); }}>Training entfernen</Button>}
        </Actions>
      </Section>

      {problem && !pending && <div className={styles.under}><Notice tone="bad">{problem}</Notice></div>}
      <Actions>
        <Button look="primary" pending={pending} onClick={save}>Plan speichern</Button>
        {plan && <Button look="danger" aria-disabled={pending} onClick={() => !pending && remove()}>Plan löschen</Button>}
      </Actions>
    </>
  );
}
