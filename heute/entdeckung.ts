/** Die Entdeckung des Tages: eine Frage zu den eigenen Werten. Sie zählt nur bis gestern, damit sie sich tagsüber nicht ändert. Kein Rat, keine Wertung. */
import { formatValue } from "../diagramme/werte";
import { type DayValue, shiftDay } from "./rechnen";

export type Discovery = { question: string; answer: string; detail: string };
export type Facts = {
  steps: DayValue[]; sleep: DayValue[]; pulse: DayValue[];
  /** Milliliter und Milligramm je Tag, nur Tage mit Eintrag. */
  water: DayValue[]; caffeine: DayValue[];
  /** Jede einzelne Angabe von 1 bis 5. */
  mood: DayValue[];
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
const weekday = inUtc({ weekday: "long" });
const date = inUtc({ weekday: "long", day: "numeric", month: "long" });
const sum = (list: DayValue[]) => list.reduce((total, { value }) => total + value, 0);
const average = (list: DayValue[]) => sum(list) / list.length;
const duration = (minutes: number) => formatValue(Math.round(minutes), "duration");
const count = (amount: number, one: string, many: string) => `${number(amount)} ${amount === 1 ? one : many}`;

/** Der Wochentag mit dem höchsten Schnitt. `null`, solange es für einen fairen Vergleich zu wenige Werte sind. */
function bestWeekday(list: DayValue[]) {
  const groups = [...Map.groupBy(list, ({ day }) => weekday(day))].map(([name, values]) => ({ name, average: average(values), count: values.length }));
  if (groups.length < 7 || groups.some((group) => group.count < PER_WEEKDAY)) return null;
  const [first, second] = groups.sort((a, b) => b.average - a.average);
  return first!.average > second!.average ? first! : null;
}
/** Der höchste Wert, bei Gleichstand der neueste. */
const highest = (list: DayValue[]) => list.reduce((best, one) => (one.value > best.value || (one.value === best.value && one.day > best.day) ? one : best));

/** Alle Fragen, zu denen es genug Werte gibt, in fester Reihenfolge. */
export function discoveriesOf(facts: Facts, today: string): Discovery[] {
  const since = <Entry extends { day: string }>(list: Entry[], days: number, until = 1) => list.filter(({ day }) => day >= shiftDay(today, -days) && day <= shiftDay(today, -until));
  const { steps, sleep, pulse, mood } = { steps: since(facts.steps, FACT_DAYS), sleep: since(facts.sleep, FACT_DAYS), pulse: since(facts.pulse, FACT_DAYS), mood: since(facts.mood, FACT_DAYS) };
  const found: (Discovery | false | null)[] = [];

  const [week, before] = [since(steps, 7), since(steps, 14, 8)];
  if (week.length === 7) {
    const change = sum(week) - sum(before);
    found.push({
      question: "Wie viele Schritte waren es in den letzten sieben Tagen?", answer: number(sum(week)),
      detail: before.length < 7 ? `Im Schnitt ${number(average(week))} am Tag.` : change === 0 ? "Genauso viele wie in den sieben Tagen davor." : `${number(Math.abs(change))} ${change > 0 ? "mehr" : "weniger"} als in den sieben Tagen davor.`,
    });
  }
  const sleepDay = bestWeekday(sleep);
  found.push(sleepDay && { question: "An welchem Wochentag wachst du nach dem längsten Schlaf auf?", answer: sleepDay.name, detail: `Im Schnitt ${duration(sleepDay.average)} in der Nacht davor.` });
  const water = since(facts.water, MONTH);
  found.push(water.length >= 3 && { question: "Wie viel Wasser hast du in 30 Tagen eingetragen?", answer: `${number(sum(water) / 1000, 1)} Liter`, detail: `An ${number(water.length)} Tagen, im Schnitt ${number(average(water) / 1000, 1)} Liter.` });
  const stepDay = bestWeekday(steps);
  found.push(stepDay && { question: "An welchem Wochentag gehst du am meisten?", answer: stepDay.name, detail: `Im Schnitt ${number(stepDay.average)} Schritte.` });
  const trainings = since(facts.trainings, MONTH);
  found.push(trainings.length > 0 && { question: "Wie lange hast du in 30 Tagen trainiert?", answer: duration(Math.max(1, trainings.reduce((total, { seconds }) => total + seconds, 0) / 60)), detail: `In ${count(trainings.length, "Training", "Trainings")}.` });
  if (sleep.length >= 7) {
    const night = highest(sleep);
    found.push({ question: "Wann hast du zuletzt so richtig lange geschlafen?", answer: duration(night.value), detail: `In der Nacht auf ${date(night.day)}, deine längste in ${FACT_DAYS} Tagen.` });
  }
  const moodDay = bestWeekday(mood);
  found.push(moodDay && { question: "An welchem Wochentag war deine Stimmung am besten?", answer: moodDay.name, detail: `Im Schnitt ${number(moodDay.average, 1)} von 5.` });
  if (pulse.length >= 7) {
    const lowest = highest(pulse.map(({ day, value }) => ({ day, value: -value })));
    found.push({ question: `Was war dein niedrigster Ruhepuls in ${FACT_DAYS} Tagen?`, answer: `${number(-lowest.value)} Schläge`, detail: `Am ${date(lowest.day)}.` });
  }
  const caffeine = since(facts.caffeine, MONTH);
  found.push(caffeine.length >= 3 && { question: "Wie viel Koffein kam in 30 Tagen zusammen?", answer: `${number(sum(caffeine))} mg`, detail: `An ${number(caffeine.length)} Tagen, im Schnitt ${number(average(caffeine))} mg.` });
  if (steps.length >= 7) {
    const top = highest(steps);
    found.push({ question: `Wie viele Schritte waren es an deinem stärksten Tag in ${FACT_DAYS} Tagen?`, answer: number(top.value), detail: `Am ${date(top.day)}.` });
  }
  return found.filter((one) => !!one);
}

/** Jeden Tag die nächste in der Reihe, auf jedem Gerät dieselbe. */
export const discoveryOf = (list: Discovery[], today: string): Discovery | null => list[Math.round(Date.parse(`${today}T00:00:00Z`) / 86_400_000) % list.length] ?? null;
