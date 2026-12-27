"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Goals } from "../ernaehrung/protokoll";
import { send } from "../gewohnheiten/haken";
import { Actions, Button, List, Notice, Section, SwitchRow } from "../ui/bausteine";
import { Choices } from "../ui/auswahl";
import { adoptPlan } from "./aktionen";
import { useSetup } from "./einstellungen";
import { Body as BodyFigure } from "./figur";
import type { Body } from "./kalorien";
import { BodySheet, useBody } from "./koerperdaten";
import { planLoad } from "./last";
import { PATH, amountText, minutesOf, partsOf } from "./programme";
import { type Activity, type Level, type TrainingGoals, activities, dailyTargets, runsFor, stepGoal } from "./tagesziele";
import styles from "./training.module.css";
import { type Place, extraPerDay, suggestPlan } from "./vorschlag";
import { durations, weekdays } from "./woche";
import { type Goal, goals } from "./ziel";

const short: Record<Goal, string> = { build: "Aufbau", lose: "Abnehmen", keep: "Halten" };
const held = {
  young: "Unter 18 rechnet die App kein Kaloriendefizit. Der Wert soll dein Gewicht ungefähr halten.",
  light: "Bei deinem Gewicht und deiner Größe rechnet die App kein Kaloriendefizit. Der Wert soll dein Gewicht ungefähr halten.",
  least: "Weniger als 1.500 kcal schlägt die App nicht vor. Damit nimmst du nach dieser Schätzung kaum oder gar nicht ab.",
};
const whole = (value: number) => Math.round(value).toLocaleString("de-DE");
const list = (days: number[]) => days.map((day) => weekdays[day]!).join(" und ");

/** Aus ein paar Angaben werden Plan, Kalorien, Schritte und Läufe. Alles nach festen Regeln und auf diesem Gerät gerechnet. */
export function SuggestForm({ person, tab, stored, food, average }: { person: string; tab: Body | null; stored: TrainingGoals | null; food: Goals | null; average: number | null }) {
  const router = useRouter();
  const setup = useSetup(person, stored?.goal);
  const [body, setBody] = useBody(person, tab);
  const [chosen, setGoal] = useState<Goal>();
  const [picked, setDays] = useState<number[]>();
  const [place, setPlace] = useState<Place>("gym");
  const [level, setLevel] = useState<Level>("new");
  const [minutes, setMinutes] = useState(60);
  const [activity, setActivity] = useState<Activity>("sitting");
  const [runs, setRuns] = useState(stored ? stored.runs !== null : true);
  const had = !!food && (food.kcal !== null || food.protein !== null || food.fat !== null || food.carbohydrates !== null);
  // Wer schon Ziele hat, entscheidet sich bewusst für neue.
  const [eat, setEat] = useState(!had && food !== null);
  // Bis zum Erfolg dieselbe Kennung: Ein zweites Senden legt keinen zweiten Plan an.
  const [id] = useState(() => crypto.randomUUID());
  const [problem, setProblem] = useState<string>();
  const [pending, start] = useTransition();

  const goal = chosen ?? setup.goal, days = picked ?? setup.days;
  const plan = suggestPlan({ goal, place, level, count: days.length, minutes, runs });
  const jog = runsFor(goal, level, runs, days);
  const targets = body && dailyTargets({ body, goal, activity, training: extraPerDay(plan, days.length, jog, body) });
  const steps = stepGoal(goal, average);
  const toggle = (day: number) => {
    const next = days.includes(day) ? days.filter((other) => other !== day) : [...days, day].sort();
    if (next.length) setDays(next);
  };
  const adopt = () => start(async () => {
    const failed = await send(() => adoptPlan({
      plan: { id, name: `${short[goal]}, ${days.length}-mal pro Woche`, days: plan },
      goals: { goal, steps, runs: jog?.count ?? null, runMinutes: jog?.minutes ?? null },
      food: eat && targets ? { kcal: String(targets.kcal), protein: String(targets.protein), fat: String(targets.fat), carbohydrates: String(targets.carbohydrates) } : null,
    }));
    setProblem(failed);
    if (failed) return;
    setup.setGoal(goal);
    setup.setDays(days);
    router.push(`${PATH}?plan=${id}`);
  });

  return (
    <>
      <div className={styles.form}>
        <div>
          <Choices legend="Was willst du erreichen?" name="ziel" options={(["build", "lose", "keep"] as const).map((key) => ({ value: key, label: goals[key].name }))} chosen={goal} onChoose={setGoal} />
        </div>
        <Choices legend="Wo trainierst du?" name="ort" options={[{ value: "gym", label: "Im Studio" }, { value: "zuhause", label: "Zuhause, ohne Geräte" }] satisfies { value: Place; label: string }[]} chosen={place} onChoose={setPlace} />
        <Choices legend="Wie viel Erfahrung hast du?" name="erfahrung" options={[{ value: "new", label: "Unter einem Jahr" }, { value: "used", label: "Mehr als ein Jahr" }] satisfies { value: Level; label: string }[]} chosen={level} onChoose={setLevel} />
        <fieldset className={styles.pick}>
          <legend>An welchen Tagen?</legend>
          <div>{weekdays.map((name, day) => <label key={name}><input type="checkbox" aria-label={name} checked={days.includes(day)} onChange={() => toggle(day)} />{name.slice(0, 2)}</label>)}</div>
        </fieldset>
        <Choices legend="Wie lange pro Training?" name="dauer" options={durations.map((value) => ({ value, label: `${value} Min.` }))} chosen={minutes} onChoose={setMinutes} />
        <Choices legend="Wie ist dein Alltag ohne Training?" name="alltag" options={(Object.keys(activities) as Activity[]).map((key) => ({ value: key, label: activities[key].name }))} chosen={activity} onChoose={setActivity} />
        <List><SwitchRow name="Auch laufen" detail="Lockere Läufe an freien Tagen" checked={runs} onChange={(event) => setRuns(event.target.checked)} /></List>
      </div>

      <Section title="Deine Tagesziele" footnote={targets ? "Geschätzt aus Gewicht, Größe, Alter, Alltag und Plan, mit der Formel für Männer wie im Gewicht-Tab. Der echte Bedarf kann um einige hundert Kalorien abweichen. Beobachte dein Gewicht zwei bis drei Wochen und passe an. Das ist keine Ernährungsberatung." : undefined}>
        <div className={styles.result}>
          {targets ? (
            <>
              <p><strong>{whole(targets.kcal)}</strong> kcal am Tag</p>
              <p>{Math.abs(targets.change) < 50 ? "Etwa so viel, wie du verbrauchst." : `Etwa ${whole(Math.round(Math.abs(targets.change) / 50) * 50)} kcal ${targets.change > 0 ? "mehr" : "weniger"}, als du mit Training im Schnitt verbrauchst.`}</p>
              <dl className={styles.numbers}>
                <div><dt>Eiweiß</dt><dd>{targets.protein} g</dd></div>
                <div><dt>Kohlenhydrate</dt><dd>{targets.carbohydrates} g</dd></div>
                <div><dt>Fett</dt><dd>{targets.fat} g</dd></div>
              </dl>
            </>
          ) : <><p>{body ? "Für dein Kalorienziel fehlen noch Größe und Alter." : "Für dein Kalorienziel fehlen noch Gewicht, Größe und Alter."}</p><div className={styles.ask}><BodySheet onSave={setBody} weight={tab?.weight} known={body} /></div></>}
          <dl className={styles.numbers}>
            <div><dt>Schritte am Tag</dt><dd>{whole(steps)}</dd></div>
            {jog && <div><dt>Läufe pro Woche</dt><dd>{jog.count}, je {jog.minutes} Min.</dd></div>}
          </dl>
          {jog && jog.days.length > 0 && <p>Zum Beispiel {list(jog.days)}, so locker, dass du dabei reden kannst.</p>}
          {average !== null && <p>Zuletzt waren es im Schnitt {whole(Math.round(average / 100) * 100)} Schritte.</p>}
        </div>
        {targets?.held && <Notice>{held[targets.held]}</Notice>}
        {targets && food && (
          <div className={styles.under}><List><SwitchRow name="Für die Ernährung übernehmen" detail={had ? `Ersetzt dein Ziel von ${food.kcal === null ? "bisher" : `${whole(food.kcal)} kcal`}. Dein Wasserziel bleibt.` : "Setzt Kalorien, Eiweiß, Kohlenhydrate und Fett."} checked={eat} onChange={(event) => setEat(event.target.checked)} /></List></div>
        )}
        {targets && !food && <Notice>Deine Ernährungsziele lassen sich gerade nicht laden und bleiben, wie sie sind.</Notice>}
      </Section>

      <Section title="Dein Plan" footnote="Nach festen Regeln zusammengestellt, jeder große Muskel möglichst zweimal pro Woche. Danach kannst du alles ändern.">
        <div className={styles.stage}>
          <div className={styles.figure}><BodyFigure load={planLoad(plan.flatMap(({ items }) => items))} /></div>
          <div className={styles.stageText}><h3>{days.length}-mal pro Woche</h3><p>{plan.length} {plan.length === 1 ? "Training" : "verschiedene Trainings"} für {goals[goal].name === "Halten" ? "das Halten" : goal === "lose" ? "das Abnehmen" : "den Aufbau"}</p></div>
        </div>
        <div className={styles.dayList}>
          {plan.map(({ name, items }) => (
            <details key={name}>
              <summary><span><strong>{name}</strong><span>{partsOf(items).work.length} Übungen, etwa {minutesOf(items)} Minuten</span></span></summary>
              <ul role="list">{partsOf(items).work.map(({ item, exercise }) => <li key={exercise.key}><span>{exercise.name}</span><span>{amountText(item, exercise)}</span></li>)}</ul>
            </details>
          ))}
        </div>
      </Section>

      {problem && !pending && <Notice tone="bad">{problem}</Notice>}
      <Actions><Button look="primary" pending={pending} onClick={adopt}>Plan übernehmen</Button></Actions>
      <p className={styles.note}>Hast du Schmerzen, eine Erkrankung oder lange nicht trainiert? Sprich vorher mit einer Ärztin oder einem Arzt.</p>
    </>
  );
}
