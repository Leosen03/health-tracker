import type { FoodRow } from "../ernaehrung/eigene";
import { nutrientFields } from "../ernaehrung/eigene";
import type { Nutrients } from "../ernaehrung/naehrwerte";
import type { Shares } from "../ernaehrung/protokoll";
import { type Ingredient, type Recipe, kcalText, recipeShares, totalsOf } from "../ernaehrung/rezept";
import { NAMELESS, isOwn } from "../training/eigene";
import { planLoad } from "../training/last";
import type { Load } from "../training/muskeln";
import { type PlanDay, parseItem } from "../training/plaene";
import type { PlanItem } from "../training/programme";
import { exerciseOf } from "../training/uebungen";

export type Kind = "plan" | "recipe";
type Row = Omit<FoodRow, "id" | "code" | "brand"> & { amount: number };
type Content = { kind: "plan"; content: { days: PlanDay[]; /** Nur eigene Übungen des Plans. */ names: Record<string, string> } } | { kind: "recipe"; content: { portions: number; items: Row[] } };

/** Eine geteilte Kopie, so wie sie `my_shared_items` liefert. */
export type Shared = {
  id: string; group: string; group_name: string; name: string; shared_at: string;
  by: { id: string; username: string; picture: string | null; me: boolean };
  /** Unter dieser Kennung liegt meine eigene Kopie, sobald ich sie übernehme. */
  copy: string;
  taken: boolean; may_delete: boolean;
} & Content;

/** Was die Karte zeichnet: glühende Muskeln oder die Scheibe eines Rezepts. */
export type Art = { load: Load } | { shares: Shares | null };
export type Look = { name: string; detail: string; art: Art };
/** Ein eigener Plan oder ein eigenes Rezept zum Auswählen. */
export type Choice = Look & { id: string; kind: Kind };
export type Cover = Choice & { by: Shared["by"]; fresh: boolean };

/** Wie bei den eigenen Plänen fallen Übungen weg, die es nicht mehr gibt. Bleibt nichts übrig, gibt es auch nichts zu zeigen. */
export const readable = (all: Shared[]): Shared[] => all.flatMap((one): Shared[] => {
  if (one.kind === "recipe") return [one];
  const days = one.content.days.map(({ name, items }) => ({ name, items: items.map(parseItem).filter((item): item is PlanItem => item !== null) })).filter(({ items }) => items.length);
  return days.length ? [{ ...one, content: { ...one.content, days } }] : [];
});

export const trainings = (count: number) => (count === 1 ? "1 Training" : `${count} Trainings`);
export const planLook = (name: string, days: PlanDay[]): Look => ({ name, detail: trainings(days.length), art: { load: planLoad(days.flatMap(({ items }) => items)) } });

/** Nährwerte einer Portion. `least`: Bei einer Zutat fehlt die Angabe, die Zahl ist also nur eine Untergrenze. */
export function perPortion({ portions, ingredients }: Pick<Recipe, "portions" | "ingredients">) {
  const totals = totalsOf(ingredients);
  const of = (key: keyof Shares | "kcal") => ({ value: totals[key].value === null ? null : totals[key].value / portions, least: totals[key].missing > 0 });
  return { kcal: of("kcal"), protein: of("protein"), fat: of("fat"), carbohydrates: of("carbohydrates") };
}
export function recipeLook({ name, portions, ingredients }: Pick<Recipe, "name" | "portions" | "ingredients">): Look {
  const { value, least } = perPortion({ portions, ingredients }).kcal;
  return { name, detail: kcalText({ value, missing: Number(least) }, " je Portion"), art: { shares: recipeShares(ingredients) } };
}

export const ingredientsOf = (items: Row[]): Ingredient[] => items.map((item, index) => {
  const nutrients = {} as Nutrients;
  for (const { key, column } of nutrientFields) nutrients[key] = item[column];
  return { id: String(index), name: item.name, amount: item.amount, unit: item.unit, nutrients };
});

export const lookOf = (shared: Shared): Look => shared.kind === "plan"
  ? planLook(shared.name, shared.content.days)
  : recipeLook({ name: shared.name, portions: shared.content.portions, ingredients: ingredientsOf(shared.content.items) });

/** Der Name einer Übung im geteilten Plan, auch einer, die jemand selbst angelegt hat. */
export const nameIn = (names: Record<string, string>, key: string) => names[key] ?? (isOwn(key) ? NAMELESS : exerciseOf(key)?.name ?? key);

const WEEK = 7 * 86_400_000;
/** Neu ist, was andere in der letzten Woche geteilt haben und ich noch nicht übernommen habe. */
export const isFresh = ({ by, taken, shared_at }: Pick<Shared, "by" | "taken" | "shared_at">, now: Date) => !by.me && !taken && now.getTime() - Date.parse(shared_at) < WEEK;

export const toCover = (shared: Shared, now: Date): Cover => ({ ...lookOf(shared), id: shared.id, kind: shared.kind, by: shared.by, fresh: isFresh(shared, now) });
