import { MEALS } from "../ernaehrung/mahlzeit";
import { perPortion } from "../ernaehrung/rezept";
import { mealIcons } from "../ernaehrung/teller";
import { Avatar } from "../freunde/bild";
import { amountText } from "../training/programme";
import { exerciseOf } from "../training/uebungen";
import { List, Row, Section } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { Picture } from "./bild";
import { type Shared, coversOf, lookOf, nameIn, recipeOf, trainings } from "./geteilt";
import { Covers } from "./karten";
import styles from "./teilen.module.css";

const HOME = "/wir/plaene";
const badge = { icon: "copy", color: "#2b7a4f" } as const;

/** Kurz, für „Wir“ und die Seite einer Gruppe: die zwei neuesten und der Weg zu allen. `group` ist die Gruppe, in der man gerade ist. */
export function SharedPreview({ shared, group }: { shared: Shared[] | "unreachable"; group?: string }) {
  if (shared === "unreachable") return <List label="Pläne und Rezepte"><Row name="Pläne und Rezepte" detail="Gerade nicht erreichbar" badge={badge} href={HOME} /></List>;
  const here = group ? shared.filter((one) => one.group === group) : shared;
  const now = new Date();
  return (
    <div className={styles.preview}>
      {here.length > 0 && <Covers covers={coversOf(here, now).slice(0, 2)} />}
      <List label="Pläne und Rezepte">
        {here.length > 0 && <Row name="Alle ansehen" detail={here.length === 1 ? "1 geteilte Kopie" : `${here.length} geteilte Kopien`} badge={badge} href={group ? `${HOME}?gruppe=${group}` : HOME} />}
        <Row name="Etwas teilen" detail="Einen Trainingsplan oder ein Rezept als Kopie" badge={{ icon: "more", color: "#5856d6" }} href={group ? `${HOME}/neu?gruppe=${group}` : `${HOME}/neu`} />
      </List>
    </div>
  );
}

/** Das große Bild. Der Name steht schon als Überschrift der Seite da, deshalb wird er hier nicht noch einmal vorgelesen. */
export function Hero({ shared }: { shared: Shared }) {
  const { name, art } = lookOf(shared);
  return (
    <div className={styles.hero}>
      <Picture art={art} />
      <div>
        <strong aria-hidden="true">{name}</strong>
        <p><Avatar person={shared.by} /><span>von {shared.by.me ? "dir" : shared.by.username}, für {shared.group_name}</span></p>
      </div>
    </div>
  );
}

const Days = ({ days, names }: Extract<Shared, { kind: "plan" }>["content"]) => (
  <Section title={days.length === 1 ? "Das Training" : `${trainings(days.length)} im Wechsel`}>
    <ul role="list" className={styles.days} aria-label="Trainings">
      {days.map(({ name, items }, index) => (
        <li key={index}>
          <details open={days.length === 1}>
            <summary>
              <span><strong>{name}</strong><span>{items.map(({ exercise }) => nameIn(names, exercise)).join(", ")}</span></span>
              <span className={styles.count}>{items.length === 1 ? "1 Übung" : `${items.length} Übungen`}</span>
              <Icon name="next" />
            </summary>
            <ul role="list">{items.map((item) => <li key={item.exercise}><span>{nameIn(names, item.exercise)}</span><span>{amountText(item, exerciseOf(item.exercise)!)}</span></li>)}</ul>
          </details>
        </li>
      ))}
    </ul>
  </Section>
);

const whole = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 0 });
const macros = [["protein", "Eiweiß"], ["fat", "Fett"], ["carbohydrates", "Kohlenhydrate"]] as const;

/** Nährwerte einer Portion, direkt unter dem Bild. Unbekanntes ist ein Strich, nie eine 0. */
export function Facts(shared: Extract<Shared, { kind: "recipe" }>) {
  const facts = perPortion(recipeOf(shared));
  const { meal, minutes, vegetarian } = shared.content;
  const show = ({ value }: { value: number | null }, unit: string) => (value === null ? <><span aria-hidden="true">–</span><span className={styles.hidden}>keine Angabe</span></> : `${whole(value)} ${unit}`);
  return (
    <>
      <dl className={styles.facts}>
        <div><dt>je Portion</dt><dd>{show(facts.kcal, "kcal")}</dd></div>
        {macros.map(([key, label]) => <div key={key}><dt>{label}</dt><dd><i data-part={key} aria-hidden="true" />{show(facts[key], "g")}</dd></div>)}
      </dl>
      {(meal || minutes || vegetarian) && (
        <ul role="list" className={styles.extras} aria-label="Zum Rezept">
          {meal && <li><Icon name={mealIcons[meal]} />{MEALS[meal].name}</li>}
          {minutes && <li>{minutes.toLocaleString("de-DE")} {minutes === 1 ? "Minute" : "Minuten"}</li>}
          {vegetarian && <li><Icon name="leaf" />Vegetarisch</li>}
        </ul>
      )}
      {Object.values(facts).some(({ value, missing }) => value !== null && missing > 0) && <p className={styles.foot}>Bei manchen Zutaten fehlen Angaben. Die Zahlen sind deshalb Untergrenzen.</p>}
    </>
  );
}

export function Contents({ shared }: { shared: Shared }) {
  if (shared.kind === "plan") return <Days {...shared.content} />;
  const { portions, items } = shared.content;
  return (
    <Section title={`Zutaten für ${portions === 1 ? "1 Portion" : `${portions} Portionen`}`}>
      <List label="Zutaten">{items.map(({ name, amount, unit }, index) => <Row key={index} name={name} value={`${amount.toLocaleString("de-DE")} ${unit}`} />)}</List>
    </Section>
  );
}
