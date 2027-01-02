"use client";

import { type ReactNode, startTransition, useRef, useState } from "react";
import { Actions, List, Notice } from "../ui/bausteine";
import { Sheet } from "../ui/blatt";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import { searchBrands } from "./aktionen";
import type { Choices, Target } from "./eintragen";
import styles from "./ernaehrung.module.css";
import { type Choice, Portion } from "./menge";
import { OwnFoods } from "./liste";
import { BarcodeScan } from "./nachschlagen";
import type { LogEntry } from "./protokoll-daten";
import { RecipeList, RecipeRow } from "./rezeptliste";
import { type BaseFood, type BaseRow, type BrandHit, type Index, brandQuery, prepare, searchBase } from "./suchen";

type Brands = { kind: "idle" } | { kind: "loading" } | { kind: "found"; hits: BrandHit[]; similar: boolean } | { kind: "busy" | "broken" | "offline" };

/** So lange nach dem letzten Buchstaben geht die Anfrage an die große Datenbank. */
const PAUSE = 400;
const NOTHING = { foods: [], similar: false };
const FIRST = { base: 5, brands: 12 };
/** So viel steht höchstens unter „Zuletzt gegessen“. */
const LATELY = 10;

const places = {
  all: { name: "Suche", label: "Lebensmittel suchen", example: "Hähnchen, Skyr, Pizza …" },
  own: { name: "Eigene", label: "Eigene Produkte suchen", example: "Name oder Marke" },
  recipes: { name: "Rezepte", label: "Rezepte suchen", example: "Name des Rezepts" },
};
type Where = keyof typeof places;

const notices = {
  busy: ["low", "Gerade kommen zu viele Abfragen an. Versuch es in einer Minute noch einmal."],
  broken: ["low", "Die Markenprodukte antworten gerade nicht. Grundlebensmittel findest du trotzdem."],
  offline: ["low", "Keine Verbindung. Markenprodukte findest du wieder, sobald du Netz hast."],
} as const;

let index: Promise<Index> | undefined;
/** Einmal laden, danach sucht das Gerät allein. Nach einem Fehler versucht es der nächste Buchstabe wieder. */
const loadIndex = () => (index ??= fetch("/grundlebensmittel.json").then(async (answer) => {
  if (!answer.ok) throw new Error();
  return prepare((await answer.json()) as BaseRow[]);
}).catch((error) => {
  index = undefined;
  throw error;
}));

const format = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 0 });
const per = (kcal: number | null, unit = "g") => (kcal === null ? "kcal: keine Angabe" : `${format(kcal)} kcal je 100 ${unit}`);

const fromBase = ({ code, name, nutrients }: BaseFood): Choice => ({ source: "base", key: code, name, detail: per(nutrients.kcal), unit: "g", nutrients, amount: 100 });
const fromBrand = ({ code, name, brand, pack, ...values }: BrandHit): Choice =>
  ({ source: "brand", key: code, name, detail: [brand, per(values.kcal)].filter(Boolean).join(", "), unit: "g", nutrients: values, amount: 100, pack, rough: true });
const fromLog = ({ id, name, unit, amount, nutrients }: LogEntry): Choice => ({ source: "log", key: id, name, detail: per(nutrients.kcal, unit), unit, nutrients, amount });

type Day = { onDone: (text: string) => void } & Target;

const Group = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className={styles.block}>
    <h3 className={styles.subhead}>{label}</h3>
    <List label={label}>{children}</List>
  </div>
);

function Hit({ pick, ...day }: { pick: Choice } & Day) {
  return (
    <li>
      <Sheet label={pick.name} title={pick.name} rowClass={styles.entry} row={(
        <>
          <span className={styles.entryText}><span className={styles.entryName}>{pick.name}</span><span className={styles.entryDetail}>{pick.detail}</span></span>
          <span className={styles.add}><Icon name="add" /></span>
        </>
      )}>
        <Portion pick={pick} {...day} />
      </Sheet>
    </li>
  );
}

const Hits = ({ label, picks, ...day }: { label: string; picks: Choice[] } & Day) => <Group label={label}>{picks.map((pick) => <Hit key={pick.key} pick={pick} {...day} />)}</Group>;

/** Lebensmittel und Rezepte gemischt, das Neueste zuerst. Ein Rezept, das es nicht mehr gibt, fällt weg. */
function Lately({ recent, recipes, recentRecipes, ...day }: Omit<Choices, "foods"> & Day) {
  const rows = [
    ...recent.map((entry) => ({ at: entry.occurredAt, row: <Hit key={`${entry.unit} ${entry.name}`} pick={fromLog(entry)} {...day} /> })),
    ...recentRecipes.flatMap(({ name, occurredAt }) => {
      const recipe = recipes.find((one) => one.name === name);
      return recipe ? [{ at: occurredAt, row: <RecipeRow key={recipe.id} recipe={recipe} {...day} /> }] : [];
    }),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, LATELY);
  return rows.length > 0 ? <Group label="Zuletzt gegessen">{rows.map(({ row }) => row)}</Group> : <p className={styles.nothing}>Such nach einem Lebensmittel oder scanne seinen Barcode. Was du einträgst, steht beim nächsten Mal hier.</p>;
}

/** Lebensmittel nach Namen suchen und eintragen. Grundlebensmittel findet das Gerät selbst, Marken unser Server bei Open Food Facts. */
export function FoodSearch({ recent, foods, recipes, recentRecipes, ...target }: Choices & Target) {
  const [where, setWhere] = useState<Where>("all");
  const [query, setQuery] = useState("");
  const [{ foods: base, similar }, setBase] = useState<{ foods: BaseFood[]; similar: boolean }>(NOTHING);
  const [brands, setBrands] = useState<Brands>({ kind: "idle" });
  const [all, setAll] = useState(false);
  const [done, setDone] = useState<string>();
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const search = (text: string, place = where) => {
    const turn = ++latest.current;
    setQuery(text);
    setWhere(place);
    setAll(false);
    setDone(undefined);
    clearTimeout(timer.current);
    // Eigenes und Rezepte filtert das Gerät. Dafür geht kein Suchwort hinaus.
    if (place !== "all" || !text.trim()) setBase(NOTHING);
    else loadIndex().then((loaded) => turn === latest.current && setBase(searchBase(loaded, text)), () => {});
    if (place !== "all" || !brandQuery(text)) return setBrands({ kind: "idle" });
    setBrands({ kind: "loading" });
    timer.current = setTimeout(() => startTransition(async () => {
      const result = await searchBrands(text).catch((): Brands => ({ kind: "offline" }));
      // Kam inzwischen ein anderes Suchwort, gilt dessen Ergebnis.
      if (turn === latest.current) startTransition(() => setBrands(result));
    }), PAUSE);
  };

  const day = { ...target, onDone: setDone };
  const hits = brands.kind === "found" ? brands.hits : [];
  const empty = brands.kind === "found" && !hits.length && !base.length;
  // Erst wenn beide Quellen nichts Genaues haben, sagt es die Seite dazu.
  const guessed = brands.kind === "found" && (similar || brands.similar) && (similar || !base.length) && (brands.similar || !hits.length);
  const more = base.length > FIRST.base || hits.length > FIRST.brands;
  const cut = <T,>(items: T[], most: number) => (all ? items : items.slice(0, most));
  return (
    <div role="group" aria-label="Lebensmittel">
      <div className={styles.find}>
        <div className={styles.search}>
          <Icon name="search" />
          <input type="search" aria-label={places[where].label} placeholder={places[where].example} value={query} maxLength={80} autoComplete="off" autoCorrect="off" spellCheck={false}
            enterKeyHint="search" onFocus={() => void loadIndex().catch(() => {})} onChange={(event) => search(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()} />
          {query && <button type="button" aria-label="Suche leeren" onClick={(event) => {
            search("");
            event.currentTarget.parentElement?.querySelector("input")?.focus();
          }}><Icon name="close" /></button>}
        </div>
        <BarcodeScan {...day} />
      </div>
      <div className={styles.places} role="group" aria-label="Woraus wählen">
        {(Object.keys(places) as Where[]).map((key) => <button key={key} type="button" aria-pressed={key === where} onClick={() => search(query, key)}>{places[key].name}</button>)}
      </div>
      {done && <Notice tone="good">{done}</Notice>}
      {where === "own" ? <div className={styles.block} role="group" aria-label="Eigene Produkte"><OwnFoods foods={foods} query={query} {...target} /></div>
        : where === "recipes" ? <div className={styles.block} role="group" aria-label="Rezepte"><RecipeList recipes={recipes} query={query} {...day} /></div>
        : query.trim() ? (
        <>
          {guessed && <p className={styles.searching}>„{query.trim()}“ gibt es so nicht. Das hier ist ähnlich:</p>}
          {base.length > 0 && <Hits label="Grundlebensmittel" picks={cut(base, FIRST.base).map(fromBase)} {...day} />}
          {hits.length > 0 && <Hits label="Marken" picks={cut(hits, FIRST.brands).map(fromBrand)} {...day} />}
          {brands.kind === "loading" && <p className={styles.searching} aria-hidden="true">Marken werden gesucht …</p>}
          <p role="status" className={empty ? styles.hint : styles.srOnly}>
            {brands.kind === "loading" || brands.kind === "idle" ? "" : empty ? "Nichts gefunden. Scanne den Barcode oder leg das Produkt unter „Eigene“ selbst an." : `${base.length + hits.length} Treffer`}
          </p>
          {brands.kind in notices && <Notice tone={notices[brands.kind as keyof typeof notices][0]}>{notices[brands.kind as keyof typeof notices][1]}</Notice>}
          {more && !all && <Actions><Button onClick={() => setAll(true)}>Mehr anzeigen</Button></Actions>}
          <p className={styles.sources}>
            Grundlebensmittel: Max Rubner-Institut, <a href="https://blsdb.de">BLS 4.0</a>, <a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>.
            {" "}Marken: <a href="https://world.openfoodfacts.org">Open Food Facts</a>, <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>, von Freiwilligen gepflegt, Fehler sind möglich.
          </p>
        </>
      ) : <Lately recent={recent} recipes={recipes} recentRecipes={recentRecipes} {...day} />}
    </div>
  );
}
