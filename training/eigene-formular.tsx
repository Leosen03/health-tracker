"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useRef, useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import { Choices } from "../ui/auswahl";
import { Actions, Button, Field, List, Notice, Section, SwitchRow } from "../ui/bausteine";
import { Sheet } from "../ui/blatt";
import { addExercise, hideExercise, renameExercise } from "./aktionen";
import { type Kind, OWN_NAME, keyFor, kinds, parseOwn } from "./eigene";
import { Body } from "./figur";
import { exerciseLoad } from "./last";
import { type Muscle, muscleKeys, muscles } from "./muskeln";
import { useCatalog } from "./namen";
import { PATH } from "./programme";
import styles from "./training.module.css";
import { type Equipment, equipment } from "./uebungen";

function Chips({ legend, options, chosen, onToggle }: { legend: string; options: Muscle[]; chosen: Muscle[]; onToggle: (muscle: Muscle) => void }) {
  return (
    <fieldset className={`${styles.chips} ${styles.wrap}`}>
      <legend className={styles.hidden}>{legend}</legend>
      {options.map((muscle) => <label key={muscle}><input type="checkbox" checked={chosen.includes(muscle)} onChange={() => onToggle(muscle)} />{muscles[muscle]}</label>)}
    </fieldset>
  );
}

const toggled = (list: Muscle[], muscle: Muscle) => (list.includes(muscle) ? list.filter((one) => one !== muscle) : [...list, muscle]);

/** Eine eigene Übung anlegen. `onDone` bekommt ihren Schlüssel und Namen. */
export function OwnForm({ text = "", onDone, onCancel }: { text?: string; onDone: (key: string, name: string) => void; onCancel?: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(text);
  const [kind, setKind] = useState<Kind>("reps");
  const [tool, setTool] = useState<Equipment>("machine");
  const [main, setMain] = useState<Muscle[]>([]);
  const [helping, setHelping] = useState<Muscle[]>([]);
  const [sides, setSides] = useState(false);
  const [problem, setProblem] = useState<{ name?: string; muscles?: string; saving?: string }>({});
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const list = useCatalog();
  const support = useMemo(() => helping.filter((muscle) => !main.includes(muscle)), [helping, main]);
  const load = useMemo(() => exerciseLoad({ main, support }), [main, support]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const parsed = parseOwn({ key: keyFor(id, { equipment: tool, kind, sides, main: main.length ? main : ["chest"], support: main.length ? support : [] }), name });
    const same = (other: string) => other.toLocaleLowerCase("de") === name.trim().toLocaleLowerCase("de");
    const wrong = {
      ...("error" in parsed ? { name: parsed.error } : list.some((exercise) => same(exercise.name)) && { name: "Eine Übung mit diesem Namen gibt es schon." }),
      ...(!main.length && { muscles: "Wähl mindestens einen Muskel, der hauptsächlich arbeitet." }),
    };
    setProblem(wrong);
    if (wrong.name) return form.current!.querySelector("input")!.focus();
    if (wrong.muscles || "error" in parsed) return;
    start(async () => {
      const failed = await send(() => addExercise(parsed));
      if (failed) setProblem({ saving: failed });
      else onDone(parsed.key, parsed.name);
    });
  };

  return (
    <form ref={form} className={styles.ownForm} onSubmit={submit} noValidate>
      <Field label="Name der Übung" name="name" autoComplete="off" maxLength={OWN_NAME} placeholder="Zum Beispiel Belt Squat" value={name} error={problem.name} onChange={(event) => setName(event.target.value)} />
      <Choices legend="Was zählt?" name="zaehlen" options={(Object.keys(kinds) as Kind[]).map((value) => ({ value, label: kinds[value] }))} chosen={kind}
        onChoose={(next) => { setKind(next); setTool(next === "cardio" ? "cardio" : tool === "cardio" ? "machine" : tool); }} />
      <label className={styles.pickOne}>Gerät
        <select value={tool} onChange={(event) => setTool(event.target.value as Equipment)}>
          {(Object.keys(equipment) as Equipment[]).map((key) => <option key={key} value={key}>{equipment[key]}</option>)}
        </select>
      </label>
      <div>
        <p className={styles.formHead}>Welche Muskeln arbeiten hauptsächlich?</p>
        <div className={styles.stage}>
          <div className={`${styles.figure} ${styles.small}`}><Body load={load} onPick={(muscle) => setMain(toggled(main, muscle))} /></div>
          <p className={styles.hint} aria-live="polite">{main.length ? main.map((muscle) => muscles[muscle]).join(", ") : "Tippe auf den Körper oder wähl darunter"}</p>
        </div>
        <Chips legend="Hauptmuskeln" options={muscleKeys} chosen={main} onToggle={(muscle) => setMain(toggled(main, muscle))} />
        {problem.muscles && <Notice tone="bad">{problem.muscles}</Notice>}
      </div>
      <details className={styles.more}>
        <summary>Muskeln, die mithelfen{support.length > 0 && ` (${support.length})`}</summary>
        <Chips legend="Helfende Muskeln" options={muscleKeys.filter((muscle) => !main.includes(muscle))} chosen={support} onToggle={(muscle) => setHelping(toggled(support, muscle))} />
      </details>
      {kind !== "cardio" && <List><SwitchRow name="Jede Seite einzeln" detail="Zum Beispiel erst links, dann rechts." checked={sides} onChange={(event) => setSides(event.target.checked)} /></List>}
      <p className={styles.lead}>Den Namen kannst du später ändern, Gerät, Zählweise und Muskeln nicht. So bleiben deine gespeicherten Sätze richtig.</p>
      {problem.saving && !pending && <Notice tone="bad">{problem.saving}</Notice>}
      <Actions>
        <Button type="submit" look="primary" pending={pending}>Übung anlegen</Button>
        {onCancel && <Button look="plain" onClick={onCancel}>Zurück zur Auswahl</Button>}
      </Actions>
    </form>
  );
}

/** Knopf mit Blatt auf der Übungsliste. Danach geht es zur neuen Übung. */
export function AddOwn() {
  const router = useRouter();
  return <Sheet icon="add" label="Eigene Übung anlegen" title="Eigene Übung"><OwnForm onDone={(key) => router.push(`${PATH}/uebungen/${key}`)} /></Sheet>;
}

function Rename({ exercise, name: before }: { exercise: string; name: string }) {
  const [name, setName] = useState(before);
  const [problem, setProblem] = useState<string>();
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const parsed = parseOwn({ key: exercise, name });
    if ("error" in parsed) return setProblem(parsed.error);
    start(async () => {
      const failed = await send(() => renameExercise(parsed));
      setProblem(failed);
      if (!failed) form.current?.closest("dialog")?.close();
    });
  };
  return (
    <form ref={form} className={styles.ownForm} onSubmit={submit} noValidate>
      <Field label="Name der Übung" name="name" autoComplete="off" maxLength={OWN_NAME} value={name} error={pending ? undefined : problem} onChange={(event) => setName(event.target.value)} />
      <Actions><Button type="submit" look="primary" pending={pending}>Speichern</Button></Actions>
    </form>
  );
}

/** Umbenennen und aus der Liste nehmen, auf der Seite der Übung. */
export function ManageOwn({ exercise, name, hidden }: { exercise: string; name: string; hidden: boolean }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string>();
  const [pending, start] = useTransition();
  const remove = () => {
    if (!window.confirm(`„${name}“ aus deiner Übungsliste nehmen? In deinen Plänen und gespeicherten Trainings bleibt sie stehen.`)) return;
    start(async () => {
      const failed = await send(() => hideExercise(exercise));
      setProblem(failed);
      if (!failed) router.push(`${PATH}/uebungen`);
    });
  };
  return (
    <Section title="Deine Übung" footnote={hidden ? "Steht nicht mehr in deiner Übungsliste, nur noch in Plänen und gespeicherten Trainings." : undefined}>
      {problem && !pending && <Notice tone="bad">{problem}</Notice>}
      <Actions>
        <Sheet icon="pen" label="Umbenennen" title="Umbenennen"><Rename exercise={exercise} name={name} /></Sheet>
        {!hidden && <Button look="danger" pending={pending} onClick={remove}>Aus der Liste nehmen</Button>}
      </Actions>
    </Section>
  );
}
