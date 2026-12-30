import { Choices } from "../ui/auswahl";
import { MEALS, type Meal, mealKeys } from "./mahlzeit";

const options = mealKeys.map((value) => ({ value, label: MEALS[value].name }));

export const MealChoice = ({ name, chosen, onChoose }: { name: string; chosen: Meal; onChoose: (meal: Meal) => void }) => (
  <Choices legend="Mahlzeit" name={name} options={options} chosen={chosen} onChoose={onChoose} />
);
