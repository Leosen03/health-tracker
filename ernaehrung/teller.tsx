import { Icon, type IconName } from "../ui/symbole";
import styles from "./ernaehrung.module.css";
import type { Meal } from "./mahlzeit";
import { type Recipe, recipeShares } from "./rezept";

export const mealIcons: Record<Meal, IconName> = { breakfast: "cup", lunch: "bowl", dinner: "moon", snack: "apple" };

/** Steht dort, wo ein Foto fehlt: ein gedeckter Teller. Sein Rand zeigt, wie sich Eiweiß, Fett und Kohlenhydrate verteilen. */
export function Plate({ recipe }: { recipe: Recipe }) {
  const shares = recipeShares(recipe.ingredients);
  const parts = shares && ([["protein", shares.protein], ["fat", shares.fat], ["carbs", shares.carbohydrates]] as const).filter(([, share]) => share > 0);
  let from = 0;
  return (
    <span className={styles.plate} aria-hidden="true">
      <svg viewBox="0 0 240 220">
        <circle className={styles.plateShadow} cx="120" cy="116" r="82" />
        <circle className={styles.plateRim} cx="120" cy="110" r="82" />
        <g transform="rotate(-90 120 110)">
          {parts?.map(([look, share]) => {
            const start = from;
            from += share;
            // Eine kleine Lücke trennt die Teile. Ein einzelner Teil schließt den Kreis.
            return <circle key={look} data-look={look} className={styles.plateShare} cx="120" cy="110" r="70" pathLength={1} strokeDasharray={`${parts.length > 1 ? Math.max(share - 0.012, 0.002) : 1} 2`} strokeDashoffset={-start} />;
          })}
        </g>
        <circle className={styles.plateWell} cx="120" cy="110" r="52" />
        <path className={styles.cutlery} d="M14 64v22a9 9 0 0 0 18 0V64M23 64v92M222 156V64c-9 5-13 18-13 31 0 8 5 13 13 13" />
      </svg>
      {recipe.meal && <Icon name={mealIcons[recipe.meal]} />}
    </span>
  );
}
