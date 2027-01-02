"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Actions, ButtonLink, Field, List, Notice, Row, Section } from "../ui/bausteine";
import { SheetBox } from "../ui/blatt";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import { lookUp } from "./aktionen";
import { parseBarcode } from "./barcode";
import type { Target } from "./eintragen";
import styles from "./ernaehrung.module.css";
import { type Choice, Portion } from "./menge";
import type { Answer, Food } from "./naehrwerte";
import { handOver } from "./produkt";
import { type Problem, Scanner, problems } from "./scanner";

type Found = Extract<Answer, { kind: "found" }>;
/** Was über dem Nummernfeld steht. `code` gibt es nur, wenn zu einer Nummer nichts bekannt ist. */
type Message = { tone: "info" | "low" | "bad"; text: string; code?: string };

const notices = {
  unknown: ["low", "Zu dieser Nummer kennt Open Food Facts kein Produkt, und du hast keines angelegt. Prüf die Nummer oder leg es selbst an."],
  busy: ["low", "Gerade kommen zu viele Abfragen an. Versuch es in einer Minute noch einmal."],
  broken: ["bad", "Open Food Facts antwortet gerade nicht. Versuch es später noch einmal."],
  offline: ["bad", "Keine Verbindung. Versuch es gleich noch einmal."],
} as const;

const format = (value: number, digits: number) => value.toLocaleString("de-DE", { maximumFractionDigits: digits });

function Amount({ text }: { text: string | null }) {
  return text ?? <span className={styles.missing}>keine Angabe</span>;
}

const footnote = (
  <span className={styles.footnote}>
    Daten von <a href="https://world.openfoodfacts.org">Open Food Facts</a>, Lizenz <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.
    {" "}Freiwillige pflegen sie, Fehler sind möglich.
  </span>
);

/** Alle Nährwerte. Fehlende stehen als „keine Angabe“ da, nie als 0. */
function FoodFacts({ food, own }: { food: Food; own: boolean }) {
  const { nutrients: n } = food;
  // Eigene Werte stehen so da, wie sie eingetippt wurden. Die von Open Food Facts haben oft Stellen, die nichts aussagen.
  const grams = (value: number | null) => (value === null ? null : `${format(value, own || value < 1 ? 2 : 1)} g`);
  const rows: [string, string | null][] = [
    ["Energie", n.kcal === null ? null : `${format(n.kcal, own ? 1 : 0)} kcal`],
    ["Fett", grams(n.fat)],
    ["davon gesättigte Fettsäuren", grams(n.saturatedFat)],
    ["Kohlenhydrate", grams(n.carbohydrates)],
    ["davon Zucker", grams(n.sugars)],
    ["Ballaststoffe", grams(n.fiber)],
    ["Eiweiß", grams(n.protein)],
    ["Salz", grams(n.salt)],
  ];
  return (
    <Section title="Nährwerte" footnote={own ? "Von dir angelegt." : footnote}>
      <p className={styles.product}>Nummer {food.code}, Angaben {food.basis}</p>
      <List label={`Nährwerte ${food.basis}`}>
        {rows.map(([name, text]) => <Row key={name} name={name} value={<Amount text={text} />} />)}
      </List>
    </Section>
  );
}

const nameOf = (food: Food) => food.name ?? "Produkt ohne Namen";
const toChoice = (answer: Found): Choice => {
  const { food } = answer;
  const common = { name: nameOf(food), detail: "", nutrients: food.nutrients, amount: 100, pack: food.pack };
  return answer.source === "own"
    ? { ...common, source: "own", key: answer.id, unit: answer.unit }
    : { ...common, source: "brand", key: food.code, unit: food.basis.startsWith("je 100 ml") ? "ml" : "g" };
};

/**
 * Der Knopf neben der Suche. Er öffnet sofort die Kamera auf dem ganzen Bildschirm, ein Fund führt direkt zur Menge.
 * Klappt etwas nicht oder möchte man lieber tippen, steht an derselben Stelle das Feld für die Nummer.
 */
export function BarcodeScan({ onDone, ...target }: { onDone: (text: string) => void } & Target) {
  const opener = useRef<HTMLButtonElement>(null);
  const scanner = useRef<HTMLDialogElement>(null);
  const result = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<"closed" | "camera" | "searching" | "number">("closed");
  const [message, setMessage] = useState<Message>();
  const [typing, setTyping] = useState(false);
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string>();
  const [found, setFound] = useState<Found>();
  const [pending, start] = useTransition();
  const latest = useRef(0);

  const film = () => {
    latest.current++;
    setMessage(undefined);
    setError(undefined);
    setView("camera");
  };
  const type = (why?: Message) => {
    setMessage(why);
    setTyping(!why);
    setView("number");
  };
  const stopped = (problem: Problem) => type({ tone: problem === "paused" ? "info" : problem === "failed" ? "bad" : "low", text: problems[problem] });

  const search = (input: string) => {
    const parsed = parseBarcode(input);
    const id = ++latest.current;
    setMessage(undefined);
    setError("error" in parsed ? parsed.error : undefined);
    if ("error" in parsed) return;
    start(async () => {
      let answer: Awaited<ReturnType<typeof lookUp>> | { kind: "offline" };
      try {
        answer = await lookUp(parsed.code);
      } catch (problem) {
        unstable_rethrow(problem); // Weiterleitungen zur Anmeldung sind für Next.js auch Fehler.
        answer = { kind: "offline" };
      }
      // Kam inzwischen eine neuere Suche oder ist der Scanner zu, gilt das hier nicht mehr.
      if (id !== latest.current) return;
      if (answer.kind === "found") {
        setFound(answer);
        scanner.current?.close();
        result.current?.showModal();
      } else if (answer.kind === "invalid") {
        type();
        setError(answer.error);
      } else if (answer.kind === "failed") type({ tone: "bad", text: answer.error });
      else {
        const [tone, text] = notices[answer.kind];
        type({ tone, text, code: answer.kind === "unknown" ? parsed.code : undefined });
      }
    });
  };

  return (
    <>
      <button ref={opener} type="button" className={`${styles.scan} ${styles.filtering}`} aria-haspopup="dialog" aria-label="Barcode scannen" onClick={() => {
        setNumber("");
        film();
        scanner.current?.showModal();
      }}><Icon name="barcode" /></button>

      <dialog ref={scanner} className={styles.scanner} aria-label="Barcode scannen" onClose={() => {
        latest.current++;
        setView("closed");
        opener.current?.focus();
      }}>
        {view !== "closed" && (
          <div className={styles.scannerBody}>
            {view === "camera" && <Scanner onProblem={stopped} onCode={(code) => {
              setNumber(code);
              setView("searching");
              search(code);
            }} />}
            {view !== "number" && (
              <>
                <div className={styles.frame} data-found={view === "searching" || undefined} aria-hidden="true">{view === "searching" && <Icon name="check" />}</div>
                <p className={styles.aim} role="status">{view === "searching" ? "Erkannt, wird gesucht …" : "Halte den Barcode in den Rahmen"}</p>
              </>
            )}
            <div className={styles.scannerHead}>
              <h2>Barcode</h2>
              <button type="button" aria-label="Schließen" onClick={() => scanner.current?.close()}><Icon name="close" /></button>
            </div>
            {view === "number" && (
              <div className={styles.numberCard}>
                {message && <Notice tone={message.tone}>{message.text}</Notice>}
                {/* Die Nummer geht vor dem Wechsel der Seite mit, nie über die Adresse. */}
                {message?.code && <div onClickCapture={() => handOver(message.code!)}><Actions><ButtonLink href="/eintragen/ernaehrung/produkt" icon="plus">Selbst anlegen</ButtonLink></Actions></div>}
                <form className={styles.form} noValidate onSubmit={(event) => {
                  event.preventDefault();
                  if (!pending) search(number);
                }}>
                  <Field label="Nummer unter dem Barcode" hint="8 bis 14 Ziffern. Leerzeichen sind egal." error={error} value={number} inputMode="numeric" autoFocus={typing}
                    autoComplete="off" enterKeyHint="search" maxLength={40} onChange={(event) => setNumber(event.target.value)} />
                  <Button type="submit" look="primary" pending={pending}>Suchen</Button>
                </form>
              </div>
            )}
            <div className={styles.scannerFoot}>
              {view === "number" && <button type="button" onClick={film}><Icon name="barcode" />Kamera einschalten</button>}
              {view === "camera" && <button type="button" onClick={() => type()}><Icon name="pen" />Nummer eintippen</button>}
              <p>Bilder der Kamera verlassen dein Gerät nie. Nur die Nummer geht an den Server der App. Ist es kein eigenes Produkt, fragt er damit bei Open Food Facts nach. <a href="/lizenzen.txt">Lizenzen des Barcode-Lesers</a></p>
            </div>
          </div>
        )}
      </dialog>

      <SheetBox ref={result} title={found ? nameOf(found.food) : "Produkt"} onClose={() => {
        setFound(undefined);
        opener.current?.focus();
      }}>
        {found && (
          <>
            <p className={styles.brand}>{found.food.brand ?? "Marke: keine Angabe"}</p>
            <Portion pick={toChoice(found)} onDone={onDone} {...target} />
            <FoodFacts food={found.food} own={found.source === "own"} />
          </>
        )}
      </SheetBox>
    </>
  );
}
