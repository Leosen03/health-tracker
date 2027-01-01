"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Actions, ButtonLink, Empty, List } from "../ui/bausteine";
import { Button } from "../ui/knopf";
import type { FoodRow } from "./eigene";
import type { Target } from "./eintragen";
import styles from "./ernaehrung.module.css";
import { LogFood } from "./menge";
import { fold, words } from "./suchen";

const NEW_FOOD = "/eintragen/ernaehrung/produkt";

/** Die kcal stehen bei der Marke, so liest sie auch ein Screenreader mit dem Namen vor. */
const detail = ({ brand, kcal, unit }: FoodRow) =>
  [brand, kcal !== null && `${kcal.toLocaleString("de-DE", { maximumFractionDigits: 1 })} kcal je 100 ${unit}`].filter(Boolean).join(", ") || undefined;

/** Der Name führt zum Ändern, „Eintragen“ öffnet darunter das Feld für die Menge. */
function OwnFood({ food, open, onToggle, ...target }: { food: FoodRow; open: boolean; onToggle: () => void } & Target) {
  const id = useId();
  const text = detail(food);
  return (
    <li>
      <div className={styles.own}>
        <Link className={styles.entry} href={`${NEW_FOOD}/${food.id}`} aria-labelledby={`${id}n`} aria-describedby={text && `${id}d`}>
          <span className={styles.entryText}>
            <span className={styles.entryName} id={`${id}n`}>{food.name}</span>
            {text && <span className={styles.entryDetail} id={`${id}d`}>{text}</span>}
          </span>
        </Link>
        <Button aria-expanded={open} aria-label={`${food.name} eintragen`} onClick={onToggle}>Eintragen</Button>
      </div>
      {open && <div className={styles.entryForm}><LogFood food={food.id} name={food.name} unit={food.unit} {...target} /></div>}
    </li>
  );
}

/** Die eigenen Produkte, deren Name oder Marke jedes Suchwort enthält. */
export function OwnFoods({ foods, query, ...target }: { foods: FoodRow[]; query: string } & Target) {
  const [open, setOpen] = useState<string>();
  const add = <ButtonLink href={NEW_FOOD} icon="plus">Produkt anlegen</ButtonLink>;
  if (!foods.length) return <Empty icon="fork" title="Noch keine eigenen Produkte" action={add}>Fehlt ein Produkt bei Open Food Facts oder hat es keinen Barcode, leg es hier an.</Empty>;
  const wanted = words(query);
  const shown = foods.filter(({ name, brand }) => wanted.every((word) => fold(`${name} ${brand ?? ""}`).includes(word)));
  return (
    <>
      {shown.length === 0 && <p role="status" className={styles.hint}>Kein eigenes Produkt passt dazu.</p>}
      <List label="Eigene Produkte">
        {shown.map((food) => <OwnFood key={food.id} food={food} open={open === food.id} onToggle={() => setOpen(open === food.id ? undefined : food.id)} {...target} />)}
      </List>
      <Actions>{add}</Actions>
    </>
  );
}
