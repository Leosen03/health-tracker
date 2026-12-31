/** Rechnen und Texte zu den Challenges. Was jemand sehen darf, entscheidet vorher die Datenbank. */
import { formatValue } from "../diagramme/werte";
import { dateOf } from "../heute/texte";
import { shiftDay } from "../heute/rechnen";

export type Kind = "race" | "together";
export type ChallengeMetric = "steps" | "sleep_minutes" | "gym";
export type Walker = {
  /** Öffentliche Kennung, nicht die des Kontos. */
  id: string; username: string; picture: string | null; me: boolean;
  /** Summe seit dem Start. Fehlt ganz, wenn man selbst nicht mitmacht, und ist `null`, solange es nichts zu zählen gibt. */
  value?: number | null;
};
/** Was `my_challenges()` liefert. */
export type Challenge = {
  id: string; group: string; group_name: string; kind: Kind; metric: ChallengeMetric;
  start: string; days: number;
  /** Schritte, Minuten Schlaf oder Tage im Gym. Beim Rennen für jede Person, sonst für alle zusammen. */
  goal: number;
  joined: boolean; may_delete: boolean; people: Walker[];
};

/** Beim Schlaf gibt es keine Rangliste, das lehnt auch die Datenbank ab. */
export const metricsFor: Record<Kind, ChallengeMetric[]> = { race: ["steps", "gym"], together: ["steps", "sleep_minutes", "gym"] };
export const lengths = [7, 14, 30];

/** Wie das Ziel eingestellt wird: je Person und Tag, beim Gym je Woche. */
export const paces: Record<ChallengeMetric, { usual: number; step: number; min: number; max: number }> = {
  steps: { usual: 10_000, step: 1_000, min: 1_000, max: 40_000 },
  sleep_minutes: { usual: 480, step: 15, min: 360, max: 600 },
  gym: { usual: 3, step: 1, min: 1, max: 7 },
};
export const goalOf = (kind: Kind, metric: ChallengeMetric, days: number, pace: number, people: number) =>
  Math.round(metric === "gym" ? (pace * days) / 7 : pace * days) * (kind === "together" ? people : 1);

/** „52.400“, „61 Std.“, „3 Tage“. Bei Schritten sagt die Seite schon, was gezählt wird. */
export function amount(metric: ChallengeMetric, value: number): string {
  if (metric === "steps") return value.toLocaleString("de-DE");
  if (metric === "gym") return value === 1 ? "1 Tag" : `${value} Tage`;
  return value < 600 ? formatValue(value, "duration") : `${Math.round(value / 60).toLocaleString("de-DE")} Std.`;
}
/** Als eigenes Wort neben anderen Angaben. */
export const metricNames: Record<ChallengeMetric, string> = { steps: "Schritte", sleep_minutes: "Schlaf", gym: "Gym" };
/** Mit Einheit, für Sätze. */
export const inWords = (metric: ChallengeMetric, value: number) => (metric === "steps" ? `${amount(metric, value)} ${value === 1 ? "Schritt" : "Schritte"}` : metric === "gym" ? `${amount(metric, value)} im Gym` : `${amount(metric, value)} Schlaf`);

/** Nach „von“ und „bei“: „12 Tagen im Gym“ */
export const afterOf = (metric: ChallengeMetric, value: number) => inWords(metric, value).replace(/(Schritte|Tage)\b/, "$1n");

const lastDay = ({ start, days }: Challenge) => shiftDay(start, days - 1);
export const isOver = (challenge: Challenge, today: string) => today > lastDay(challenge);

/** So viele Tage kommen nach heute noch. */
const daysLeft = (challenge: Challenge, today: string) => (Date.parse(lastDay(challenge)) - Date.parse(today)) / 86_400_000;
export function timing(challenge: Challenge, today: string): string {
  const left = daysLeft(challenge, today);
  if (left < 0) return `beendet am ${dateOf(lastDay(challenge), today)}`;
  return left === 0 ? "endet heute" : left === 1 ? "endet morgen" : `noch ${left} Tage`;
}

export function titleOf({ kind, days, people }: Challenge): string {
  if (kind === "race") return days === 7 ? "Wochenrennen" : days === 14 ? "Rennen über 2 Wochen" : "Rennen über 30 Tage";
  return people.length < 2 ? "Gemeinsamer Gipfel" : `Gipfel zu ${["zweit", "dritt", "viert"][people.length - 2]}`;
}

export type Ranked = Walker & { place: number };
/** Der höchste Wert oben, gleiche Werte teilen sich den Platz. Wer noch keinen Wert hat, steht unten. */
export function ranking(people: Walker[]): Ranked[] {
  const sorted = [...people].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  return sorted.map((one) => ({ ...one, place: 1 + sorted.filter(({ value }) => (value ?? -1) > (one.value ?? -1)).length }));
}

export type Headline = { above: string; big: string; below: string };
/** Der Text auf dem Bild. */
export function headline(challenge: Challenge, today: string): Headline {
  const { kind, metric, goal, joined, people } = challenge;
  const over = isOver(challenge, today);
  if (!joined) return { above: kind === "race" ? "Ziel für jede Person" : "Ziel für alle zusammen", big: amount(metric, goal), below: inWords(metric, goal).replace(`${amount(metric, goal)} `, "") };
  if (kind === "together") {
    const sum = total(people);
    // Ganze Stunden abgerundet, sonst stünde kurz vor dem Ziel schon das Ziel da.
    const shown = metric === "sleep_minutes" && sum >= 600 ? Math.floor(sum / 60) * 60 : sum;
    return { above: sum >= goal ? "Gipfel erreicht" : over ? "Am Ende zusammen" : "Bisher zusammen", big: amount(metric, shown), below: `von ${afterOf(metric, goal)}` };
  }
  const ranked = ranking(people);
  const me = ranked.find((one) => one.me)!;
  if (me.value == null) return over ? { above: "Am Ende", big: "Kein Wert", below: "Von dir kam nichts an" } : { above: "Los geht’s", big: "Start", below: "Dein erster Wert fehlt noch" };
  const above = me.value >= goal ? (over ? "Gipfel erreicht, am Ende Platz" : "Gipfel erreicht, Platz") : over ? "Am Ende Platz" : "Du bist auf Platz";
  const ahead = ranked.filter(({ place }) => place < me.place).at(-1);
  const others = ranked.filter((one) => !one.me);
  const tied = others.find(({ place }) => place === me.place);
  const next = others.find(({ place }) => place > me.place);
  const gap = (a: number, b: number) => inWords(metric, a - b);
  const below = others.length === 0 ? inWords(metric, me.value)
    : ahead ? `${gap(ahead.value!, me.value)} bis ${ahead.username}`
    : tied ? `Gleichauf mit ${tied.username}`
    : me.value === 0 ? `${next!.username} hat noch keinen Wert`
    : `${gap(me.value, next!.value ?? 0)} vor ${next!.username}`;
  return { above, big: String(me.place), below };
}

/** Das Ergebnis in zwei Worten, für die Liste der beendeten. */
export function outcome({ kind, goal, joined, people }: Challenge): string | undefined {
  if (!joined) return undefined;
  if (kind === "together") return total(people) >= goal ? "Gipfel erreicht" : `${Math.floor((total(people) / goal) * 100)} %`;
  const me = ranking(people).find((one) => one.me)!;
  return me.value == null ? undefined : `Platz ${me.place}`;
}

export const total = (people: Walker[]) => people.reduce((sum, { value }) => sum + (value ?? 0), 0);

/** Was bis zum gemeinsamen Gipfel fehlt, auf alle und die übrigen Tage verteilt. Für Schlaf gibt es das nicht: Niemand soll dafür nachholen. */
export function remaining(challenge: Challenge, today: string): { big: string; detail?: string } | null {
  const { metric, goal, people } = challenge;
  const missing = goal - total(people);
  if (missing <= 0 || isOver(challenge, today)) return null;
  const left = daysLeft(challenge, today) + 1; // Heute zählt mit.
  const detail = metric === "steps" ? `Das sind etwa ${(Math.ceil(missing / people.length / left / 100) * 100).toLocaleString("de-DE")} Schritte pro Person und Tag.`
    : metric === "gym" && people.length > 1 ? `Das sind etwa ${amount("gym", Math.ceil(missing / people.length))} pro Person.` : undefined;
  return { big: amount(metric, missing), detail };
}
