import { type Entry, type Field, type Values, describeEntry, scales } from "./eintrag";
import { localTime } from "./zeit";

export type Scale = (typeof scales)[number]["key"];
/** Eine gewählte Stufe und die Uhrzeit, ab der sie galt. */
export type Step = { value: number; time: string };
/** Etwas, das am Tag mehrmals vorkommen kann und seine eigene Uhrzeit behält. `id` ist die Zeile, in der es steht. */
export type Item = { id: string; what: "caffeine_mg" | "breathing_minutes" | "meditation_minutes"; amount: number; time: string; /** Name des Getränks, falls bekannt. */ name: string | null };

export type DayState = {
  day: string;
  /** Der letzte Schritt gilt, davor steht der Verlauf. */
  ratings: Record<Scale, Step[]>;
  drinks: Item[];
  exercises: Item[];
  caffeine: number | null;
  alcohol: number | null;
  breathing: number | null;
  meditation: number | null;
  note: string | null;
  custom: Values["custom"];
};

const localOf = ({ occurred_at, time_zone }: Pick<Entry, "occurred_at" | "time_zone">) => localTime(new Date(occurred_at), time_zone);

/** Der Kalendertag eines Eintrags an dem Ort, an dem er entstand. */
export const dayOf = (entry: Pick<Entry, "occurred_at" | "time_zone">) => localOf(entry).slice(0, 10);

/** Alle Tage mit Einträgen, der neueste zuerst. */
export const daysOf = (rows: Entry[]) => [...new Set(rows.map(dayOf))].sort().reverse();

/**
 * Teilt gelesene Zeilen in ganze Tage auf, höchstens `count`, der neueste zuerst. `rows` sind die neuesten zuerst.
 * `cut`: Es gibt noch mehr Zeilen als diese. Dann fehlt dem ältesten Tag vielleicht etwas, und er kommt erst auf die nächste Seite.
 * `older` ist der Tag, vor dem die nächste Seite beginnt.
 */
export function pageOf(rows: Entry[], { count, cut, before }: { count: number; cut: boolean; before?: string }) {
  const all = daysOf(rows).filter((day) => before === undefined || day < before);
  // Ein Tag beginnt irgendwo auf der Welt schon um 10 Uhr UTC am Tag davor.
  const whole = all.filter((day) => !cut || Date.parse(`${day}T00:00:00Z`) - 14 * 60 * 60_000 >= Date.parse(rows.at(-1)!.occurred_at));
  const days = (whole.length ? whole : all.slice(0, 1)).slice(0, count);
  return { rows: rows.filter((row) => days.includes(dayOf(row))), older: cut || all.length > days.length ? days.at(-1) : undefined };
}

/** Älteste zuerst. Es zählt der Zeitpunkt, denn die Uhrzeit gibt es bei der Zeitumstellung doppelt. */
export const inOrder = (rows: Entry[]) => [...rows].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at) || (a.id < b.id ? -1 : 1));

/** Rechnet aus allen Zeilen, was an einem Tag gilt. In einer Zeile dürfen mehrere Werte stehen, so wie früher. */
export function stateOf(rows: Entry[], day: string): DayState {
  const today = inOrder(rows.filter((row) => dayOf(row) === day)).map((row) => ({ ...row, time: localOf(row).slice(11) }));

  const steps = (key: Scale) =>
    today
      .flatMap(({ [key]: value, time }) => (value === null ? [] : [{ value, time }]))
      .filter(({ value }, index, all) => value !== all[index - 1]?.value);
  const items = (...kinds: Item["what"][]): Item[] =>
    today.flatMap((row) => kinds.flatMap((what) => (row[what] === null ? [] : [{ id: row.id, what, amount: row[what], time: row.time, name: what === "caffeine_mg" ? row.drink : null }])));
  const sum = (key: Item["what"] | "alcohol_drinks") => {
    const amounts = today.flatMap((row) => row[key] ?? []);
    return amounts.length ? Math.round(amounts.reduce((total, amount) => total + amount, 0) * 100) / 100 : null;
  };

  return {
    day,
    ratings: { mood: steps("mood"), energy: steps("energy"), stress: steps("stress") },
    drinks: items("caffeine_mg"),
    exercises: items("breathing_minutes", "meditation_minutes"),
    caffeine: sum("caffeine_mg"),
    alcohol: sum("alcohol_drinks"),
    breathing: sum("breathing_minutes"),
    meditation: sum("meditation_minutes"),
    note: today.flatMap((row) => row.note ?? []).join("\n") || null,
    custom: Object.assign({}, ...today.map((row) => row.custom)) as Values["custom"],
  };
}

/** Kurzfassung eines Tages, ohne Notiz. Nicht Eingetragenes fehlt. */
export function describeDay(state: DayState, fields: Field[]) {
  const ratings = scales.flatMap(({ key, name, words }) => {
    const [now, before] = state.ratings[key].toReversed();
    if (!now) return [];
    return [`${name} ${words[now.value - 1]}${before ? ` (geändert, vorher ${words[before.value - 1]})` : ""}`];
  });
  const rest = { mood: null, energy: null, stress: null, caffeine_mg: state.caffeine, drink: null, alcohol_drinks: state.alcohol, breathing_minutes: state.breathing, meditation_minutes: state.meditation, note: null, custom: state.custom };
  return [...ratings, ...describeEntry(rest, fields)];
}
