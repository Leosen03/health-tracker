"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import { Actions, ButtonLink, Notice } from "../ui/bausteine";
import { Button } from "../ui/knopf";
import { Icon } from "../ui/symbole";
import styles from "./ernaehrung.module.css";
import { type Attempt, PAGE, dayHref, dayName, useDay, zone } from "./gemeinsam";
import { MEALS, type Meal, mealKeys, withPlace } from "./mahlzeit";
import { Macros } from "./menge";
import { type Recipe, kcalText, parsePortions, perPortion, recipeShares, scaleRecipe } from "./rezept";
import { logRecipe, shopRecipe } from "./rezept-aktionen";
import { RecipePicture } from "./rezeptfoto";
import { NumberLine } from "./zeile";

/** Wohin eingetragen wird. `meal` steht nur fest, wenn man über das Plus einer Mahlzeit kommt. */
export type Use = { tag?: string; meal?: Meal; first: string; eat: Attempt; shop: Attempt };

const amountText = (portions: number) => `${portions.toLocaleString("de-DE")} ${portions === 1 ? "Portion" : "Portionen"}`;

/** Das Blatt eines Rezepts: ansehen, in eine Mahlzeit eintragen, auf die Einkaufsliste setzen, zum Ändern. */
export function RecipeSheet({ recipe, tag, meal: wanted, first, eat, shop, onDone }: { recipe: Recipe; /** Bleibt auf der Seite und meldet den Erfolg hier, statt zum Tag zu wechseln. */ onDone?: (text: string) => void } & Use) {
  const { today, day } = useDay(tag, first);
  const router = useRouter();
  const sheet = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState("1");
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [done, setDone] = useState<string>();
  const [which, setWhich] = useState<Meal | "shop">();
  const [pending, start] = useTransition();
  const label = dayName(day, today);
  const totals = perPortion(recipe);
  const checked = parsePortions(typed);
  const wantedPortions = "error" in checked ? undefined : checked.portions;
  const scaled = wantedPortions === undefined ? undefined : scaleRecipe(recipe, wantedPortions);
  // Solange die Eingabe nicht gilt, stehen die Mengen da, wie sie gespeichert sind.
  const shown = Array.isArray(scaled) ? { portions: wantedPortions!, items: scaled } : { portions: recipe.portions, items: recipe.ingredients };

  const run = (action: Meal | "shop") => {
    if (pending) return;
    // Erst leeren: Ein Screenreader liest dieselbe Meldung sonst kein zweites Mal vor.
    setDone(undefined);
    setFailed(undefined);
    setError("error" in checked ? checked.error : undefined);
    if ("error" in checked) return sheet.current?.querySelector("input")?.focus();
    const { portions } = checked;
    setWhich(action);
    start(async () => {
      const problem = action === "shop"
        ? await send(() => shopRecipe(shop.idFor(`${recipe.id} ${portions}`), recipe.id, typed))
        : await send(() => logRecipe(eat.idFor(`${recipe.id} ${portions} ${day} ${action}`), recipe.id, typed, zone(), day, action));
      if (problem) return setFailed(problem);
      if (action === "shop") {
        shop.finish();
        return setDone(`${amountText(portions)} „${recipe.name}“ auf der Einkaufsliste.`);
      }
      eat.finish();
      sheet.current?.closest("dialog")?.close();
      if (onDone) return onDone(`${amountText(portions)} „${recipe.name}“ bei ${MEALS[action].name} eingetragen.`);
      // Dort ist die Mahlzeit aufgeklappt, der neue Eintrag also zu sehen.
      router.push(dayHref(day, today, { meal: action }));
    });
  };

  return (
    <div ref={sheet} className={styles.portion}>
      <div className={styles.photo}><RecipePicture recipe={recipe} /></div>
      <div className={styles.card}>
        <p className={styles.recipeFacts}>
          <strong>{kcalText(totals.kcal)}</strong> je Portion{recipe.minutes !== null && `, ${recipe.minutes.toLocaleString("de-DE")} ${recipe.minutes === 1 ? "Minute" : "Minuten"}`}
          {recipe.vegetarian && <span className={styles.leaf}><Icon name="leaf" />Vegetarisch</span>}
        </p>
        <Macros shares={recipeShares(recipe.ingredients)} amounts={totals} />
      </div>
      <div className={styles.card}>
        <NumberLine label="Portionen" value={typed} error={error} inputMode="decimal" readOnly={pending} onChange={(event) => setTyped(event.target.value)} />
        <h3 className={styles.subhead}>Zutaten für {amountText(shown.portions)}</h3>
        <ul className={styles.parts} role="list" aria-label="Zutaten">
          {shown.items.map(({ id, name, amount, unit }) => (
            <li key={id}><span>{name}</span><span className={styles.entryValue}>{amount.toLocaleString("de-DE", { maximumFractionDigits: 1 })} {unit}</span></li>
          ))}
        </ul>
      </div>
      <div role="group" aria-labelledby={`${recipe.id}e`}>
        <h3 className={styles.subhead} id={`${recipe.id}e`}>Eintragen bei</h3>
        {day !== today && <p className={styles.hint}>Für {label === "Gestern" ? "gestern" : label}.</p>}
        {/* Bis die Antwort da ist, sind alle Knöpfe gesperrt: Sonst ließe sich derselbe Versuch zweimal schicken. */}
        <div className={styles.targets}>
          {mealKeys.map((key) => (
            <Button key={key} look={key === wanted ? "primary" : "secondary"} pending={pending && which === key} aria-disabled={pending} onClick={() => run(key)}>{MEALS[key].name}</Button>
          ))}
        </div>
      </div>
      {failed && <Notice tone="bad">{failed}</Notice>}
      {done && <Notice tone="good">{done}</Notice>}
      <Actions>
        <Button icon="clipboard" pending={pending && which === "shop"} aria-disabled={pending} onClick={() => run("shop")}>Auf die Einkaufsliste</Button>
        <ButtonLink look="plain" icon="pen" href={withPlace(`${PAGE}/rezept/${recipe.id}`, { tag, meal: wanted })}>Rezept ändern</ButtonLink>
        {recipe.ingredients.length > 0 && <ButtonLink look="plain" icon="circles" href={`/wir/plaene/neu?was=${recipe.id}`}>Mit Gruppe teilen</ButtonLink>}
      </Actions>
    </div>
  );
}
