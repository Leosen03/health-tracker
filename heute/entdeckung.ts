/** Die Entdeckung des Tages: eine Frage zu den eigenen Werten. Sie zählt nur bis gestern, damit Einträge von heute sie nicht ändern. Kein Rat, keine Wertung. */
import { formatValue } from "../diagramme/werte";
import { type Days, type Spark, sparkNames, sparks } from "./funken";
import { type DayValue, shiftDay } from "./rechnen";

export type Discovery = { question: string; answer: string; detail: string };
export type Facts = {
  steps: DayValue[]; sleep: DayValue[]; pulse: DayValue[];
  /** Milliliter und Milligramm je Tag, nur Tage mit Eintrag. */
  water: DayValue[]; caffeine: DayValue[];
  /** Schnitt des Tages, von 1 bis 5. */
  mood: DayValue[];
  habits: { name: string; days: string[] }[];
  /** In welchen Bereichen an welchem Tag etwas steht. */
  days: Days;
  trainings: { day: string; seconds: number }[];
};

/** So viele Tage zurück zählen die Fragen ohne eigenen Zeitraum. */
export const FACT_DAYS = 90;
const MONTH = 30;
/** Ein Wochentag zählt erst mit so vielen Werten, und verglichen wird erst, wenn es für alle sieben reicht. */
const PER_WEEKDAY = 3;

const number = (value: number, digits = 0) => value.toLocaleString("de-DE", { maximumFractionDigits: digits });
const inUtc = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("de-DE", { ...options, timeZone: "UTC" });
  return (day: string) => format.format(new Date(`${day}T00:00:00Z`));
};
export const weekday = inUtc({ weekday: "long" });
const date = inUtc({ weekday: "long", day: "numeric", month: "long" });
const sum = (list: DayValue[]) => list.reduce((total, { value }) => total + value, 0);
const average = (list: DayValue[]) => sum(list) / list.length;
const duration = (minutes: number) => formatValue(Math.round(minutes), "duration");
const count = (amount: number, one: string, many: string) => `${number(amount)} ${amount === 1 ? one : many}`;

/** Der Wochentag mit dem höchsten Schnitt. `null`, solange es für einen fairen Vergleich zu wenige Werte sind oder der Vorsprung kleiner als `step` ist. */
function bestWeekday(list: DayValue[], step: number) {
  const groups = [...Map.groupBy(list, ({ day }) => weekday(day))].map(([name, values]) => ({ name, average: average(values), count: values.length }));
  if (groups.length < 7 || groups.some((group) => group.count < PER_WEEKDAY)) return null;
  const [first, second] = groups.sort((a, b) => b.average - a.average);
  return first!.average - second!.average >= step ? first! : null;
}
/** Der höchste Wert, bei Gleichstand der neueste. */
const highest = (list: DayValue[]) => list.reduce((best, one) => (one.value > best.value || (one.value === best.value && one.day > best.day) ? one : best));

/** Jede Frage hat ihren festen Platz. Gibt es zu ihr noch nicht genug Werte, steht dort `null`. */
export function discoveriesOf(facts: Facts, today: string): (Discovery | null)[] {
  const from = shiftDay(today, -FACT_DAYS);
  const yesterday = shiftDay(today, -1);
  const since = <Entry extends { day: string }>(list: Entry[], first = from, last = yesterday) => list.filter(({ day }) => day >= first && day <= last);
  const month = shiftDay(today, -MONTH);
  const [steps, sleep, pulse, mood] = [since(facts.steps), since(facts.sleep), since(facts.pulse), since(facts.mood)];
  const [water, caffeine, trainings] = [since(facts.water, month), since(facts.caffeine, month), since(facts.trainings, month)];
  const [week, before] = [since(steps, shiftDay(today, -7)), since(steps, shiftDay(today, -14), shiftDay(today, -8))];
  const change = sum(week) - sum(before);
  const sleepDay = bestWeekday(sleep, 5);
  const stepDay = bestWeekday(steps, 100);
  const moodDay = bestWeekday(mood, 0.1);
  const night = sleep.length >= 7 && highest(sleep);
  const top = steps.length >= 7 && highest(steps);
  const lowest = pulse.length >= 7 && highest(pulse.map(({ day, value }) => ({ day, value: -value })));
  const inMonth = (list: string[]) => list.filter((day) => day >= month && day <= yesterday);
  const [habit, other] = facts.habits.map(({ name, days }) => ({ name, count: inMonth(days).length })).sort((a, b) => b.count - a.count);
  const tracked = inMonth([...facts.days.keys()]);
  const often = (spark: Spark) => tracked.filter((day) => facts.days.get(day)!.has(spark)).length;
  const favorite = sparks.reduce((best, spark) => (often(spark) > often(best) ? spark : best));

  return [
    stepDay && { question: "An welchem Wochentag gehst du am meisten?", answer: stepDay.name, detail: `Im Schnitt ${number(stepDay.average)} Schritte, gerechnet aus ${steps.length} Tagen.` },
    night && { question: "Wie lang war deine längste Nacht bis gestern?", answer: duration(night.value), detail: `In der Nacht auf ${date(night.day)}, verglichen mit ${sleep.length - 1} anderen Nächten.` },
    water.length >= 3 && sum(water) >= 1000 && { question: "Wie viel Wasser hast du in 30 Tagen eingetragen?", answer: `${number(sum(water) / 1000, 1)} Liter`, detail: `An ${water.length} Tagen, im Schnitt ${number(average(water) / 1000, 1)} Liter.` },
    moodDay && { question: "An welchem Wochentag war deine Stimmung am besten?", answer: moodDay.name, detail: `Im Schnitt ${number(moodDay.average, 1)} von 5, gerechnet aus ${mood.length} Tagen.` },
    week.length === 7 && {
      question: "Wie viele Schritte waren es in den letzten sieben Tagen?", answer: number(sum(week)),
      detail: before.length < 7 ? `Im Schnitt ${number(average(week))} am Tag.` : change === 0 ? "Genauso viele wie in den sieben Tagen davor." : `${number(Math.abs(change))} ${change > 0 ? "mehr" : "weniger"} als in den sieben Tagen davor.`,
    },
    habit && other && habit.count >= 3 && habit.count > other.count && { question: "Welche Gewohnheit hast du in 30 Tagen am häufigsten abgehakt?", answer: habit.name, detail: `An ${habit.count} Tagen. Auf Platz zwei: ${other.name} mit ${other.count}.` },
    sleepDay && { question: "In welcher Nacht schläfst du meist am längsten?", answer: `Auf ${sleepDay.name}`, detail: `Im Schnitt ${duration(sleepDay.average)}, gerechnet aus ${sleep.length} Nächten.` },
    trainings.length > 0 && { question: "Wie lange hast du in 30 Tagen trainiert?", answer: duration(Math.max(1, trainings.reduce((total, { seconds }) => total + seconds, 0) / 60)), detail: `In ${count(trainings.length, "Training", "Trainings")}.` },
    top && { question: "Wie viele Schritte waren es an deinem stärksten Tag bis gestern?", answer: number(top.value), detail: `Am ${date(top.day)}, verglichen mit ${steps.length - 1} anderen Tagen.` },
    // Die einzige Frage, die jeder nach drei Tagen mit Einträgen bekommt, ganz gleich in welchem Bereich.
    tracked.length >= 3 && { question: "An wie vielen der letzten 30 Tage hast du etwas eingetragen?", answer: `${tracked.length} Tage`, detail: `Am häufigsten beim Bereich ${sparkNames[favorite]}, an ${count(often(favorite), "Tag", "Tagen")}.` },
    lowest && { question: "Was war dein niedrigster Ruhepuls bis gestern?", answer: number(-lowest.value), detail: `Schläge pro Minute am ${date(lowest.day)}, verglichen mit ${pulse.length - 1} anderen Tagen.` },
    caffeine.length >= 3 && { question: "Wie viel Koffein kam in 30 Tagen zusammen?", answer: `${number(sum(caffeine))} mg`, detail: `An ${caffeine.length} Tagen, im Schnitt ${number(average(caffeine))} mg.` },
  ].map((one) => one || null);
}

/** Jeden Tag ist der nächste Platz dran, auf jedem Gerät derselbe. Ist er leer, rückt die nächste Frage nach. */
export function discoveryOf(list: (Discovery | null)[], today: string): Discovery | null {
  const first = Math.round(Date.parse(`${today}T00:00:00Z`) / 86_400_000) % list.length;
  return [...list.slice(first), ...list.slice(0, first)].find((one) => one) ?? null;
}
