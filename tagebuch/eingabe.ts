import { localDay } from "../diagramme/zeitraum";
import { type Entry, type Field, Invalid, MAX_NAME, MAX_NOTE, clean, isId, numberIn, rating, scales } from "./eintrag";
import { type Item, type Scale, dayOf, inOrder } from "./tag";
import { isDay, isTimeZone, localTime, toInstant } from "./zeit";

type What = Item["what"];
/** Was jemand im Tagebuch tut. `target` ist die Zeile, in der das Getränk oder die Übung steht. */
export type Change =
  | { kind: "rate"; scale: Scale; /** null wählt ab. */ value: number | null }
  | { kind: "add"; what: "caffeine_mg" | "alcohol_drinks"; amount: number; drink: string | null }
  /** Alkohol des ganzen Tages, null heißt nichts eingetragen. */
  | { kind: "total"; amount: number | null }
  | { kind: "amount"; target: string; what: What; /** null entfernt. */ amount: number | null }
  | { kind: "time"; target: string; what: What; time: string }
  | { kind: "note"; text: string }
  | { kind: "field"; field: string; value: number | boolean | null };
/** Eine Eingabe mit dem Zeitpunkt des Tippens. Legt sie eine Zeile an, bekommt die ihre Kennung. Zweimal gesendet wirkt sie wie einmal. */
export type Input = Change & { id: string; day: string; at: string; timeZone: string };
/** Eingabe, wie sie aus Feldern kommt. Zahlen sind noch Text. */
export type RawInput = Record<string, unknown> & { kind: Change["kind"] };

export type Write = { insert: Entry } | { update: string; values: Partial<Entry> } | { remove: string };

const TEN_MINUTES = 10 * 60_000;
const TOLERANCE = 5 * 60_000;
const EARLIEST = Date.parse("2000-01-01T00:00:00Z");
export const GONE = "Den Eintrag gibt es nicht mehr.";
const RELOAD = "Lade die Seite neu und versuch es noch einmal.";

const limits: Record<What | "alcohol_drinks", [name: string, low: number, high: number, whole: boolean]> = {
  caffeine_mg: ["Koffein", 0, 2000, true],
  alcohol_drinks: ["Alkohol", 0, 50, false],
  breathing_minutes: ["Atemübung", 1, 240, true],
  meditation_minutes: ["Meditation", 1, 240, true],
};

const known = <T extends string>(value: unknown, ...allowed: T[]): T => {
  if (allowed.includes(value as T)) return value as T;
  throw new Invalid(RELOAD);
};
const idIn = (value: unknown) => {
  if (isId(value)) return value;
  throw new Invalid(RELOAD);
};
/** Fehlt eine Angabe ganz, ist das kein Leeren. */
const given = (value: unknown) => {
  if (value === undefined) throw new Invalid(RELOAD);
  return typeof value === "number" ? String(value) : (value ?? "");
};
const amountIn = (value: unknown, what: keyof typeof limits) => numberIn(given(value), ...limits[what]);
const neededIn = (value: unknown, what: keyof typeof limits) => amountIn(value, what) ?? numberIn("?", ...limits[what])!;

function changeIn(raw: Record<string, unknown>, fields: Field[]): Change {
  const items = Object.keys(limits).filter((what) => what !== "alcohol_drinks") as What[];
  switch (raw.kind) {
    case "rate": {
      const { key, name } = scales.find((scale) => scale.key === raw.scale) ?? { key: known(raw.scale), name: "" };
      if (raw.value === undefined) throw new Invalid(RELOAD);
      return { kind: "rate", scale: key, value: rating(raw.value, name) };
    }
    case "add": {
      const what = known(raw.what, "caffeine_mg", "alcohol_drinks");
      const drink = (what === "caffeine_mg" && clean(raw.drink)) || null;
      if (drink && [...drink].length > MAX_NAME) throw new Invalid(`Der Name ist zu lang. Möglich sind ${MAX_NAME} Zeichen.`);
      return { kind: "add", what, amount: neededIn(raw.amount, what), drink };
    }
    case "total":
      return { kind: "total", amount: amountIn(raw.amount, "alcohol_drinks") };
    case "amount": {
      const what = known(raw.what, ...items);
      return { kind: "amount", target: idIn(raw.target), what, amount: amountIn(raw.amount, what) };
    }
    case "time":
      if (typeof raw.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)) throw new Invalid("Gib die Uhrzeit vollständig ein.");
      return { kind: "time", target: idIn(raw.target), what: known(raw.what, ...items), time: raw.time };
    case "note": {
      if (typeof raw.text !== "string") throw new Invalid(RELOAD);
      const text = clean(raw.text);
      if ([...text].length > MAX_NOTE) throw new Invalid(`Die Notiz ist zu lang. Möglich sind ${MAX_NOTE} Zeichen.`);
      return { kind: "note", text };
    }
    case "field": {
      const field = fields.find(({ id }) => id === raw.field);
      if (!field) throw new Invalid("Das eigene Feld gibt es nicht mehr. Lade die Seite neu.");
      if (field.type === "number") return { kind: "field", field: field.id, value: numberIn(given(raw.value), field.name, -999_999, 999_999) };
      if (raw.value !== null && typeof raw.value !== "boolean") throw new Invalid(`${field.name}: Wähl Ja oder Nein.`);
      return { kind: "field", field: field.id, value: raw.value };
    }
    default:
      throw new Invalid(RELOAD);
  }
}

/** Trägt etwas Neues ein, statt nur Vorhandenes zu berichtigen oder zu entfernen. */
const addsTo = (change: Change) =>
  change.kind === "add" || (change.kind === "total" && change.amount !== null) || (change.kind === "note" && change.text !== "") || ((change.kind === "rate" || change.kind === "field") && change.value !== null);

/** Prüft eine Eingabe, im Browser vor dem Senden und auf dem Server noch einmal. Nur Bekanntes kommt durch. */
export function parseInput(raw: unknown, fields: Field[], now: Date): { error: string } | { input: Input } {
  const { id, day, at, timeZone, ...rest } = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  try {
    if (!isTimeZone(timeZone)) throw new Invalid(timeZone === undefined ? RELOAD : "Die Zeitzone ist unbekannt.");
    const instant = typeof at === "string" ? new Date(at) : null;
    if (!instant || Number.isNaN(instant.getTime())) throw new Invalid(RELOAD);
    if (!isDay(day)) throw new Invalid(typeof day === "string" && /^\d{4}-/.test(day) && day < "2000-01-02" ? "Der Tag liegt zu weit zurück." : RELOAD);
    // Ein Jahr mit weniger oder mehr als vier Ziffern ließe sich unten nicht mit dem Tag vergleichen.
    if (instant.getTime() < EARLIEST) throw new Invalid(RELOAD);
    if (instant.getTime() > now.getTime() + TOLERANCE) throw new Invalid("Die Uhr deines Geräts geht vor. Stell sie richtig und trag es noch einmal ein.");
    const change = changeIn(rest, fields);
    // Nach einer Reise nach Westen stehen vielleicht schon Einträge von „morgen“ da. Berichtigen und entfernen geht trotzdem.
    if (day > localDay(instant, timeZone) && addsTo(change)) throw new Invalid("Der Tag liegt in der Zukunft.");
    if ("target" in change && change.target === id) throw new Invalid(RELOAD);
    return { input: { id: idIn(id), day, at: instant.toISOString(), timeZone, ...change } };
  } catch (error) {
    if (error instanceof Invalid) return { error: error.message };
    throw error;
  }
}

const NOTHING = { mood: null, energy: null, stress: null, caffeine_mg: null, drink: null, alcohol_drinks: null, breathing_minutes: null, meditation_minutes: null, note: null, custom: {} };
/** Ein Getränkename allein ist keine Angabe. */
const isEmpty = ({ mood, energy, stress, caffeine_mg, alcohol_drinks, breathing_minutes, meditation_minutes, note, custom }: Entry) =>
  [mood, energy, stress, caffeine_mg, alcohol_drinks, breathing_minutes, meditation_minutes, note].every((value) => value === null) && Object.keys(custom).length === 0;

/** Ändert eine Zeile. Steht danach nichts mehr darin, verschwindet sie ganz. */
const put = (row: Entry, values: Partial<Entry>): Write => (isEmpty({ ...row, ...values }) ? { remove: row.id } : { update: row.id, values });
const without = (what: What) => (what === "caffeine_mg" ? { caffeine_mg: null, drink: null } : { [what]: null });
const omit = (custom: Entry["custom"], field: string) => Object.fromEntries(Object.entries(custom).filter(([id]) => id !== field));

/**
 * Was eine Eingabe an den Zeilen ändert. Der Server schreibt das Ergebnis, der Browser zeigt damit vorab, was gilt.
 * Die Reihenfolge zählt: Erst wird geschrieben, dann geleert. Bricht es dazwischen ab, geht nichts verloren,
 * und dieselbe Eingabe noch einmal führt ans Ziel.
 *
 * `now` ist die Ankunft beim Server. Hat eine Eingabe von heute ohne Internet gewartet, kann ein anderes Gerät inzwischen
 * Neueres gespeichert haben. Das hat sie nicht gekannt, deshalb fasst sie es nicht an.
 */
export function changes(all: Entry[], input: Input, now = Date.parse(input.at)): Write[] | { error: string } {
  const at = new Date(input.at);
  const live = localDay(at, input.timeZone) === input.day;
  const late = live && now - at.getTime() > TEN_MINUTES;
  const whole = inOrder(all.filter((row) => dayOf(row) === input.day));
  const rows = late ? whole.filter((row) => Date.parse(row.occurred_at) <= at.getTime()) : whole;
  const instant = live ? at : toInstant(`${input.day}T12:00`, input.timeZone)!;
  const create = (values: Partial<Entry>): Write => ({ insert: { ...NOTHING, id: input.id, occurred_at: instant.toISOString(), time_zone: input.timeZone, ...values } });
  // Die Zeile dieser Eingabe steht schon da, nur die Antwort ging verloren.
  const arrived = whole.some(({ id }) => id === input.id);

  switch (input.kind) {
    case "rate": {
      const { scale, value } = input;
      const having = rows.filter((row) => row[scale] !== null);
      if (value === null) return having.map((row) => put(row, { [scale]: null }));
      if (arrived) return [];
      // Eine etwas spätere Zeile zählt mit, sonst gewönne bei zwei Geräten die Uhr, die vorgeht.
      const last = having.findLast((row) => !live || Date.parse(row.occurred_at) <= at.getTime() + TEN_MINUTES);
      if (last?.[scale] === value) return [];
      if (last && (!live || at.getTime() - Date.parse(last.occurred_at) <= TEN_MINUTES)) return [put(last, { [scale]: value })];
      return [create({ [scale]: value })];
    }
    case "add":
      return arrived ? [] : [create({ [input.what]: input.amount, ...(input.what === "caffeine_mg" && { drink: input.drink }) })];
    case "total": {
      const { amount } = input;
      const glasses = rows.filter((row) => row.alcohol_drinks !== null);
      if (amount === null) return glasses.map((row) => put(row, { alcohol_drinks: null }));
      if (arrived) return [];
      const round = (value: number) => Math.round(value * 100) / 100;
      const sum = round(glasses.reduce((total, row) => total + row.alcohol_drinks!, 0));
      if (glasses.length === 0 || amount > sum) return [create({ alcohol_drinks: round(amount - sum) })];
      // Weniger: von hinten abziehen. Bei 0 bleibt die erste Zeile mit 0 stehen, denn auch das ist eine Angabe.
      let left = round(sum - amount);
      return glasses.toReversed().flatMap((row) => {
        const rest = round(Math.max(0, row.alcohol_drinks! - left));
        left = round(left - (row.alcohol_drinks! - rest));
        const next = rest === 0 && (amount > 0 || row !== glasses[0]) ? null : rest;
        return next === row.alcohol_drinks ? [] : [put(row, { alcohol_drinks: next })];
      });
    }
    case "amount": {
      const row = whole.find(({ id }) => id === input.target);
      if (!row || row[input.what] === null) return input.amount === null ? [] : { error: GONE };
      if (input.amount === null) return [put(row, without(input.what))];
      return row[input.what] === input.amount ? [] : [put(row, { [input.what]: input.amount })];
    }
    case "time": {
      const row = whole.find(({ id }) => id === input.target);
      if (!row || row[input.what] === null) return arrived ? [] : { error: GONE };
      if (localTime(new Date(row.occurred_at), row.time_zone).slice(11) === input.time) return [];
      const moved = toInstant(`${input.day}T${input.time}`, row.time_zone)!;
      if (moved > at) return { error: "Die Uhrzeit liegt in der Zukunft." };
      const rest = put(row, without(input.what));
      if ("remove" in rest) return [{ update: row.id, values: { occurred_at: moved.toISOString() } }];
      // In der Zeile steht noch anderes, das seine Uhrzeit behält. Das Getränk oder die Übung zieht in eine eigene um.
      const own = { ...NOTHING, id: input.id, occurred_at: moved.toISOString(), time_zone: row.time_zone, [input.what]: row[input.what], drink: input.what === "caffeine_mg" ? row.drink : null };
      return [...(arrived ? [] : [{ insert: own }]), rest];
    }
    case "note": {
      if (arrived || (late && whole.some(({ note }) => note === input.text))) return [];
      const [last, ...others] = rows.filter((row) => row.note !== null).toReversed();
      if (!input.text) return [last, ...others].flatMap((row) => (row ? [put(row, { note: null })] : []));
      if (!last) return [create({ note: input.text })];
      return [...(last.note === input.text ? [] : [put(last, { note: input.text })]), ...others.map((row) => put(row, { note: null }))];
    }
    case "field": {
      const { field, value } = input;
      if (arrived) return [];
      const [last, ...others] = rows.filter((row) => row.custom[field] !== undefined).toReversed();
      const clear = (row: Entry) => put(row, { custom: omit(row.custom, field) });
      if (value === null) return [last, ...others].flatMap((row) => (row ? [clear(row)] : []));
      if (!last) return [create({ custom: { [field]: value } })];
      return [...(last.custom[field] === value ? [] : [put(last, { custom: { ...last.custom, [field]: value } })]), ...others.map(clear)];
    }
  }
}

/** Die Zeilen, wie sie nach der Eingabe aussehen. Was nicht geht, ändert nichts. */
export function applied(rows: Entry[], input: Input): Entry[] {
  const writes = changes(rows, input);
  if ("error" in writes) return rows;
  return writes.reduce((list, write) => {
    if ("insert" in write) return [...list, write.insert];
    if ("remove" in write) return list.filter(({ id }) => id !== write.remove);
    return list.map((row) => (row.id === write.update ? { ...row, ...write.values } : row));
  }, rows);
}
