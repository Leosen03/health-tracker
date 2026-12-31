"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Section } from "../ui/bausteine";
import { cutOff, measureOf } from "./fortschritt";
import { Gear } from "./geraet";
import { useNames } from "./namen";
import { PATH } from "./programme";
import { BAR, type Best, type RecordOf, type Top } from "./rekorde";
import styles from "./rekorde.module.css";
import { kilos, setText } from "./saetze";
import { exerciseOf } from "./uebungen";

const FIRST = 4;
const tidy = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
/** Erst das Gewicht, dann die Wiederholungen: „100 kg × 5“. */
const topText = ({ weight, reps, seconds }: Top) => (weight ? `${kilos(weight)} × ${reps}` : setText({ exercise: "", set: 1, reps, seconds }));

function gainText({ exercise, top, before }: Best) {
  if (before === null) return null;
  const measure = measureOf(exercise);
  const more = top.value - before;
  if (measure !== "best") return `${tidy(more)} ${measure === "reps" ? "Wdh." : "Sek."} mehr als vorher`;
  // Unter 100 Gramm wäre gerundet „0 kg mehr“.
  return more < 0.05 ? "Knapp besser als vorher" : `${tidy(more)} kg mehr als vorher`;
}

/** Der beste Satz groß, mit dem Gerät dazu. */
function Hero({ best }: { best: Best }) {
  const nameOf = useNames();
  const { exercise, top } = best;
  const gain = gainText(best);
  return (
    <>
      <Gear exercise={exercise} weight={top.weight} wide />
      <h3>{nameOf(exercise)}</h3>
      <dl>
        <div><dt>Bester Satz</dt><dd>{topText(top)}</dd></div>
        {measureOf(exercise) === "best" && <div><dt>Geschätztes Maximum</dt><dd>{tidy(top.value)} kg</dd></div>}
      </dl>
      {gain && <p className={styles.gain}>{gain}</p>}
    </>
  );
}

export function Records({ records, today }: { records: RecordOf[]; today: string }) {
  const nameOf = useNames();
  const [all, setAll] = useState(false);
  const [newest, ...others] = records;
  if (!newest) return null;
  const year = today.slice(0, 4);
  const dateOf = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("de-DE", { day: "numeric", month: "long", ...(day.slice(0, 4) !== year && { year: "numeric" }), timeZone: "UTC" });
  const recent = cutOff(today, 7);
  // Beim ersten Mal ist jeder Satz der beste. „Neu“ ist erst, was einen früheren Wert schlägt.
  const isNew = ({ day, before }: RecordOf) => before !== null && day >= recent;
  const barbell = records.some(({ exercise, top }) => top.weight && exerciseOf(exercise)?.equipment === "barbell");
  return (
    <Section title="Bestleistungen" footnote={`Bei Gewichten zählt der Satz mit dem höchsten geschätzten Maximum, auch aus älteren Trainings.${barbell ? ` Die Scheiben auf der Langhantel gelten für eine Stange von ${BAR} kg. Was sich damit nicht genau auflegen lässt, ist abgerundet.` : ""}`}>
      <div className={styles.records}>
        <Link className={styles.hero} href={`${PATH}/uebungen/${newest.exercise}`}>
          <p className={styles.when}><span>{dateOf(newest.day)}</span>{isNew(newest) && <em>Neu</em>}</p>
          <Hero best={newest} />
        </Link>
        {others.length > 0 && (
          <ul role="list" aria-label="Weitere Bestleistungen" className={styles.grid}>
            {(all ? others : others.slice(0, FIRST)).map((record) => (
              <li key={record.exercise}>
                <Link href={`${PATH}/uebungen/${record.exercise}`}>
                  <Gear exercise={record.exercise} weight={record.top.weight} />
                  <span className={styles.text}>
                    <span className={styles.name}>{nameOf(record.exercise)}{isNew(record) && <em>Neu</em>}</span>
                    <strong>{topText(record.top)}</strong>
                    <small>{dateOf(record.day)}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {others.length > FIRST && <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Weniger anzeigen" : `Alle ${records.length} Bestleistungen`}</button>}
      </div>
    </Section>
  );
}

/** Der Moment nach einem Rekord, bevor die Auswertung kommt. */
export function Celebration({ bests, onNext }: { bests: Best[]; onNext: () => void }) {
  const nameOf = useNames();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [first, ...others] = bests;
  return (
    <section className={styles.party} aria-labelledby="rekord">
      <p>Training beendet</p>
      <h2 id="rekord" ref={heading} tabIndex={-1}>{bests.length === 1 ? "Neue Bestleistung" : `${bests.length} neue Bestleistungen`}</h2>
      <Hero best={first!} />
      {others.length > 0 && <ul role="list" aria-label="Weitere Bestleistungen">{others.map((best) => <li key={best.exercise}><span>{nameOf(best.exercise)}</span><strong>{topText(best.top)}</strong></li>)}</ul>}
      <button type="button" onClick={onNext}>Weiter</button>
    </section>
  );
}
