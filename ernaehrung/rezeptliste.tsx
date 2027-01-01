"use client";

import { Actions, ButtonLink, Empty, List } from "../ui/bausteine";
import { Sheet } from "../ui/blatt";
import { Icon } from "../ui/symbole";
import type { Target } from "./eintragen";
import styles from "./ernaehrung.module.css";
import { PAGE } from "./gemeinsam";
import { withPlace } from "./mahlzeit";
import { type Recipe, kcalText, perPortion } from "./rezept";
import { RecipeSheet } from "./rezeptblatt";
import { findRecipes } from "./rezeptsuche";

type Props = { onDone: (text: string) => void } & Target;

/** Ein Rezept als Zeile, wie ein Lebensmittel in der Suche. */
export function RecipeRow({ recipe, attempt, onDone, ...target }: { recipe: Recipe } & Props) {
  return (
    <li>
      <Sheet label={recipe.name} title={recipe.name} rowClass={styles.entry} row={(
        <>
          <span className={styles.entryText}><span className={styles.entryName}>{recipe.name}</span><span className={styles.entryDetail}>Rezept, {kcalText(perPortion(recipe).kcal)} je Portion</span></span>
          <span className={styles.add}><Icon name="add" /></span>
        </>
      )}>
        <RecipeSheet recipe={recipe} eat={attempt} shop={attempt} onDone={onDone} {...target} />
      </Sheet>
    </li>
  );
}

export function RecipeList({ recipes, query, ...props }: { recipes: Recipe[]; query: string } & Props) {
  const create = <ButtonLink href={withPlace(`${PAGE}/rezept`, props)} icon="plus">Rezept anlegen</ButtonLink>;
  if (!recipes.length) return <Empty icon="book" title="Noch keine Rezepte" action={create}>Ein Rezept fasst deine eigenen Produkte zusammen. So trägst du alles auf einmal ein.</Empty>;
  const { found } = findRecipes(recipes, query, []);
  return (
    <>
      {found.length === 0 && <p role="status" className={styles.hint}>Kein Rezept passt dazu.</p>}
      <List label="Rezepte">{found.map((recipe) => <RecipeRow key={recipe.id} recipe={recipe} {...props} />)}</List>
      <Actions>{create}</Actions>
    </>
  );
}
