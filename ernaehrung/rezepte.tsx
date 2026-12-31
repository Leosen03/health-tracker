"use client";

import { useId, useState } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { ButtonLink, Empty } from "../ui/bausteine";
import { Sheet } from "../ui/blatt";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import styles from "./ernaehrung.module.css";
import { PAGE, useAttempt } from "./gemeinsam";
import { withPlace } from "./mahlzeit";
import { type Recipe, kcalText, perPortion } from "./rezept";
import { RecipeSheet, type Use } from "./rezeptblatt";
import { RecipePicture } from "./rezeptfoto";
import { FILTERS, type Filter, filterKeys, findRecipes, shelves } from "./rezeptsuche";

const countText = (count: number) => `${count} ${count === 1 ? "Rezept" : "Rezepte"}`;

function FilterSheet({ chosen, onChange, count }: { chosen: Filter[]; onChange: (filters: Filter[]) => void; count: number }) {
  return (
    <div className={styles.filters}>
      <div className={styles.chips} role="group" aria-label="Nur zeigen">
        {filterKeys.map((key) => {
          const on = chosen.includes(key);
          return <button key={key} type="button" aria-pressed={on} onClick={() => onChange(on ? chosen.filter((other) => other !== key) : [...chosen, key])}>{FILTERS[key].name}</button>;
        })}
      </div>
      <Button look="primary" onClick={(event) => event.currentTarget.closest("dialog")?.close()}>{countText(count)} anzeigen</Button>
    </div>
  );
}

/** Eine Karte zum Antippen, mit dem Foto oder einem gezeichneten Teller. */
function Dish({ recipe }: { recipe: Recipe }) {
  const { kcal } = perPortion(recipe);
  return (
    <>
      <RecipePicture recipe={recipe} />
      <span className={styles.dishName}>{recipe.name}</span>
      <span className={styles.dishFacts}>
        <span>{kcalText(kcal)}{kcal.value !== null && <span className={styles.srOnly}> je Portion</span>}</span>
        {recipe.vegetarian && <span className={styles.leaf}><Icon name="leaf" />Vegetarisch</span>}
      </span>
    </>
  );
}

export function Recipes({ recipes, ...target }: { recipes: Recipe[] } & Omit<Use, "eat" | "shop">) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filter[]>([]);
  // Hier und nicht im Blatt: Nach einem Netzfehler überleben die Kennungen auch das Schließen.
  const eat = useAttempt();
  const shop = useAttempt();
  const create = withPlace(`${PAGE}/rezept`, target);
  const list = <ButtonLink href={withPlace(`${PAGE}/einkauf`, target)} icon="clipboard">Einkaufsliste</ButtonLink>;
  if (recipes.length === 0) {
    return (
      <div className={styles.recipes} role="region" aria-label="Rezepte">
        <Empty icon="book" title="Noch keine Rezepte" action={<div className={styles.pills}><ButtonLink look="primary" href={create} icon="plus">Rezept anlegen</ButtonLink>{list}</div>}>Ein Rezept fasst deine eigenen Produkte zusammen. So trägst du alles auf einmal ein.</Empty>
      </div>
    );
  }

  const { found, unknown } = findRecipes(recipes, query, filters);
  const searching = query.trim() !== "" || filters.length > 0;
  const reset = () => {
    setQuery("");
    setFilters([]);
  };
  return (
    <div className={styles.recipes} role="region" aria-label="Rezepte">
      <WhenReady>
        <div className={styles.find}>
          <div className={styles.search}>
            <Icon name="search" />
            <input type="search" aria-label="Rezepte suchen" placeholder="Rezepte suchen" value={query} maxLength={80} autoComplete="off" autoCorrect="off" spellCheck={false}
              enterKeyHint="search" onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()} />
            {query && <button type="button" aria-label="Suche leeren" onClick={(event) => {
              setQuery("");
              event.currentTarget.parentElement?.querySelector("input")?.focus();
            }}><Icon name="close" /></button>}
          </div>
          <Sheet label="Filter" title="Filter" rowClass={filters.length ? `${styles.scan} ${styles.filtering}` : styles.scan}
            row={<><Icon name="filter" /><span className={styles.srOnly}>Filter{filters.length > 0 && `, ${filters.length} aktiv`}</span></>}>
            <FilterSheet chosen={filters} onChange={setFilters} count={found.length} />
          </Sheet>
        </div>
      </WhenReady>
      <div className={styles.pair}><ButtonLink href={create} icon="plus"><span><span className={styles.srOnly}>Rezept </span>Anlegen</span></ButtonLink>{list}</div>
      <p role="status" className={found.length ? styles.srOnly : styles.nothing}>{found.length === 0 ? "Kein Rezept passt dazu." : searching ? countText(found.length) : ""}</p>
      {shelves(found).map(({ name, recipes: row }, index) => (
        <section key={name} aria-labelledby={`${id}${index}`}>
          <h2 id={`${id}${index}`}>{name}</h2>
          <ul role="list" className={styles.shelf}>
            {row.map((recipe) => (
              <li key={recipe.id}><Sheet title={recipe.name} label={recipe.name} rowClass={styles.dish} row={<Dish recipe={recipe} />}><RecipeSheet recipe={recipe} eat={eat} shop={shop} {...target} /></Sheet></li>
            ))}
          </ul>
        </section>
      ))}
      {unknown > 0 && <p className={styles.hint}>{unknown === 1 ? "Bei 1 Rezept fehlt eine Angabe dazu, deshalb steht es hier nicht." : `Bei ${unknown} Rezepten fehlt eine Angabe dazu, deshalb stehen sie hier nicht.`} Eintragen kannst du sie unter „Rezept ändern“.</p>}
      {searching && (found.length === 0 || unknown > 0) && <Button onClick={reset}>Alle Rezepte zeigen</Button>}
    </div>
  );
}
