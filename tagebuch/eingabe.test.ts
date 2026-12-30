import { describe, expect, test } from "vitest";
import { type Change, type Input, applied, changes, parseInput } from "./eingabe";
import type { Entry, Field } from "./eintrag";
import { stateOf } from "./tag";

// Erfundene Eingaben. Im Januar liegt Berlin eine Stunde vor UTC: 08:10 Uhr ist 07:10 in UTC.
const DAY = "2026-01-15";
const SAUNA = "00000000-0000-4000-8000-0000000000f1";
const SCREEN = "00000000-0000-4000-8000-0000000000f2";
const fields: Field[] = [{ id: SAUNA, name: "Sauna", type: "boolean", archived: true }, { id: SCREEN, name: "Bildschirmzeit", type: "number", archived: false }];
const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const row = (number: number, occurred_at: string, values: Partial<Entry> = {}): Entry => ({
  id: id(number), occurred_at, time_zone: "Europe/Berlin",
  mood: null, energy: null, stress: null, caffeine_mg: null, drink: null, alcohol_drinks: null, breathing_minutes: null, meditation_minutes: null, note: null, custom: {}, ...values,
});
/** Eine Eingabe um diese Uhrzeit in UTC. */
const input = (number: number, time: string, change: Change, rest: Partial<Input> = {}): Input =>
  ({ id: id(number), day: DAY, at: `${DAY}T${time}:00.000Z`, timeZone: "Europe/Berlin", ...change, ...rest }) as Input;
const rate = (value: number | null): Change => ({ kind: "rate", scale: "mood", value });
const coffee = (amount = 90, drink: string | null = "Kaffee"): Change => ({ kind: "add", what: "caffeine_mg", amount, drink });
const glass: Change = { kind: "add", what: "alcohol_drinks", amount: 1, drink: null };
const total = (amount: number | null): Change => ({ kind: "total", amount });
const after = (rows: Entry[], ...inputs: Input[]) => inputs.reduce(applied, rows);
const moods = (rows: Entry[]) => stateOf(rows, DAY).ratings.mood.map(({ time, value }) => [time, value]);
const alcohol = (rows: Entry[]) => stateOf(rows, DAY).alcohol;

describe("Stufe", () => {
  test("die erste bekommt eine Zeile zum Zeitpunkt des Tippens", () => {
    expect(after([], input(1, "07:10", rate(4)))).toEqual([row(1, `${DAY}T07:10:00.000Z`, { mood: 4 })]);
  });

  test("innerhalb von zehn Minuten wird berichtigt, die Uhrzeit bleibt", () => {
    expect(after([], input(1, "07:10", rate(4)), input(2, "07:20", rate(3)))).toEqual([row(1, `${DAY}T07:10:00.000Z`, { mood: 3 })]);
  });

  test("danach kommt eine neue Zeile dazu, und der Verlauf bleibt", () => {
    const rows = after([], input(1, "07:10", rate(4)), input(2, "07:20", rate(3), { at: `${DAY}T07:20:00.001Z` }));
    expect(rows).toHaveLength(2);
    expect(moods(rows)).toEqual([["08:10", 4], ["08:20", 3]]);
  });

  test("dieselbe Stufe noch einmal ändert nichts", () => {
    expect(changes([row(1, `${DAY}T07:10:00Z`, { mood: 4 })], input(2, "12:00", rate(4)))).toEqual([]);
  });

  test("andere Stufen zählen für die zehn Minuten nicht", () => {
    const rows = [row(1, `${DAY}T07:10:00Z`, { mood: 4 }), row(2, `${DAY}T11:55:00Z`, { energy: 2 })];
    expect(moods(after(rows, input(3, "12:00", rate(2))))).toEqual([["08:10", 4], ["13:00", 2]]);
  });

  test("kommt eine alte Eingabe verspätet an, bleibt der spätere Wert gültig", () => {
    const rows = [row(1, `${DAY}T12:00:00Z`, { mood: 2 })];
    expect(moods(after(rows, input(2, "10:00", rate(4))))).toEqual([["11:00", 4], ["13:00", 2]]);
  });

  test("geht die Uhr eines Geräts etwas nach, gilt trotzdem das zuletzt Getippte", () => {
    const rows = [row(1, `${DAY}T12:00:00Z`, { mood: 2 })];
    expect(moods(after(rows, input(2, "11:58", rate(4))))).toEqual([["13:00", 4]]);
  });

  test("was lange gewartet hat, fasst nichts an, das inzwischen auf einem anderen Gerät dazukam", () => {
    const arrival = Date.parse(`${DAY}T12:00:00Z`);
    const late = (rows: Entry[], one: Input) => changes(rows, one, arrival);
    const rated = [row(1, `${DAY}T07:00:00Z`, { mood: 4 }), row(2, `${DAY}T10:00:00Z`, { mood: 2 })];
    expect(late(rated, input(9, "09:52", rate(5)))).toEqual([{ insert: row(9, `${DAY}T09:52:00.000Z`, { mood: 5 }) }]);
    expect(late(rated, input(9, "09:00", rate(null)))).toEqual([{ remove: id(1) }]);
    const glasses = ["07:00", "10:00", "11:00"].map((time, index) => row(index + 1, `${DAY}T${time}:00Z`, { alcohol_drinks: 1 }));
    expect(late(glasses, input(9, "07:05", total(0.5)))).toEqual([{ update: id(1), values: { alcohol_drinks: 0.5 } }]);
    const fields = [row(1, `${DAY}T10:00:00Z`, { custom: { [SAUNA]: true } })];
    expect(late(fields, input(9, "08:00", { kind: "field", field: SAUNA, value: null }))).toEqual([]);
    // Kommt die Eingabe gleich an, gilt sie für den ganzen Tag, auch wenn eine Uhr etwas vorgeht.
    expect(changes(rated, input(9, "09:52", rate(null)), Date.parse(`${DAY}T09:53:00Z`))).toEqual([{ remove: id(1) }, { remove: id(2) }]);
  });

  test("zwei Notizen, die sich nicht kannten, bleiben beide stehen", () => {
    const arrival = Date.parse(`${DAY}T12:00:00Z`);
    const rows = [row(1, `${DAY}T11:00:00Z`, { note: "neuer" })];
    expect(changes(rows, input(9, "08:00", { kind: "note", text: "älter" }), arrival)).toEqual([{ insert: row(9, `${DAY}T08:00:00.000Z`, { note: "älter" }) }]);
    // Beim ersten Mal kam sie an, nur die Antwort ging verloren.
    expect(changes(rows, input(9, "08:00", { kind: "note", text: "neuer" }), arrival)).toEqual([]);
  });

  test("abwählen leert alle Zeilen des Tages und löscht nur die, in denen nichts mehr steht", () => {
    const rows = [row(1, `${DAY}T07:00:00Z`, { mood: 4 }), row(2, `${DAY}T08:00:00Z`, { mood: 3, note: "bleibt" }), row(3, "2026-01-14T08:00:00Z", { mood: 5 })];
    expect(after(rows, input(9, "12:00", rate(null)))).toEqual([row(2, `${DAY}T08:00:00Z`, { note: "bleibt" }), rows[2]]);
  });

  test("abwählen gelingt auch, wenn es beim ersten Mal mittendrin abbrach", () => {
    const rows = [row(1, `${DAY}T07:00:00Z`, { mood: 4 }), row(2, `${DAY}T08:00:00Z`, { mood: 3, note: "bleibt" })];
    const writes = changes(rows, input(9, "12:00", rate(null)));
    expect(writes).toHaveLength(2);
    expect(after([rows[1]!], input(9, "12:00", rate(null)))).toEqual(after(rows, input(9, "12:00", rate(null))));
  });
});

describe("vergangener Tag", () => {
  const later = (number: number, change: Change) => input(number, "09:00", change, { at: "2026-01-17T09:00:00.000Z" });
  test("Neues bekommt 12 Uhr", () => {
    expect(after([], later(1, coffee()), later(2, rate(4))).map(({ occurred_at }) => occurred_at)).toEqual([`${DAY}T11:00:00.000Z`, `${DAY}T11:00:00.000Z`]);
  });
  test("eine andere Stufe ersetzt den letzten Wert ohne „Geändert“", () => {
    expect(moods(after([row(1, `${DAY}T07:10:00Z`, { mood: 4 })], later(2, rate(2))))).toEqual([["08:10", 2]]);
    expect(moods(after([row(1, `${DAY}T07:10:00Z`, { mood: 4 }), row(2, `${DAY}T17:05:00Z`, { mood: 3 })], later(3, rate(2))))).toEqual([["08:10", 4], ["18:05", 2]]);
  });
  test("ob ein Tag vergangen ist, entscheidet der Ort des Geräts", () => {
    // 23:30 Uhr am 15. in New York ist in UTC schon der 16.
    const late = input(1, "", rate(4), { at: "2026-01-16T04:30:00.000Z", timeZone: "America/New_York" });
    expect(after([], late)).toMatchObject([{ occurred_at: "2026-01-16T04:30:00.000Z", time_zone: "America/New_York" }]);
  });
});

describe("Getränke und Übungen", () => {
  test("jedes Getränk ist eine Zeile mit Namen, frei eingetipptes Koffein hat keinen", () => {
    const rows = after([], input(1, "07:10", coffee()), input(2, "11:30", coffee(80, "Espresso")), input(3, "12:00", coffee(35, null)));
    expect(stateOf(rows, DAY).drinks.map(({ time, name, amount }) => [time, name, amount])).toEqual([["08:10", "Kaffee", 90], ["12:30", "Espresso", 80], ["13:00", null, 35]]);
  });

  test("entfernen nimmt den Namen mit und lässt alles andere stehen", () => {
    const rows = [row(1, `${DAY}T07:00:00Z`, { caffeine_mg: 90, drink: "Kaffee", mood: 4 }), row(2, `${DAY}T08:00:00Z`, { caffeine_mg: 80, drink: "Espresso" })];
    const remove = (number: number, target: number) => input(number, "12:00", { kind: "amount", target: id(target), what: "caffeine_mg", amount: null });
    expect(after(rows, remove(8, 1), remove(9, 2))).toEqual([row(1, `${DAY}T07:00:00Z`, { mood: 4 })]);
    // Ein zweites Mal ist das Ziel schon erreicht, das ist kein Fehler.
    expect(changes([], remove(9, 2))).toEqual([]);
  });

  test("eine andere Menge ändert nur diese Zeile, eine fehlende Zeile ist ein Fehler", () => {
    const change = input(9, "12:00", { kind: "amount", target: id(1), what: "breathing_minutes", amount: 7 });
    expect(after([row(1, `${DAY}T07:00:00Z`, { breathing_minutes: 5 })], change)).toEqual([row(1, `${DAY}T07:00:00Z`, { breathing_minutes: 7 })]);
    expect(changes([], change)).toEqual({ error: "Den Eintrag gibt es nicht mehr." });
    expect(changes([row(1, `${DAY}T07:00:00Z`, { mood: 5 })], change)).toEqual({ error: "Den Eintrag gibt es nicht mehr." });
  });
});

describe("Uhrzeit ändern", () => {
  const move = (time: string, rest: Partial<Input> = {}) => input(9, "12:00", { kind: "time", target: id(1), what: "caffeine_mg", time }, rest);
  test("verschiebt die Zeile am selben Tag, an dem Ort, an dem sie entstand", () => {
    expect(after([row(1, `${DAY}T10:00:00Z`, { caffeine_mg: 90 })], move("07:45"))).toEqual([row(1, `${DAY}T06:45:00.000Z`, { caffeine_mg: 90 })]);
    const away = row(1, `${DAY}T10:00:00Z`, { caffeine_mg: 90, time_zone: "Asia/Tokyo" });
    expect(after([away], move("01:00"))).toEqual([{ ...away, occurred_at: "2026-01-14T16:00:00.000Z" }]);
  });

  test("dieselbe Uhrzeit lässt den genauen Zeitpunkt stehen", () => {
    expect(changes([row(1, `${DAY}T10:00:42.123Z`, { caffeine_mg: 90 })], move("11:00"))).toEqual([]);
  });

  test("steht mehr in der Zeile, zieht nur das Getränk um", () => {
    const rows = [row(1, `${DAY}T07:00:00Z`, { caffeine_mg: 90, drink: "Kaffee", mood: 4 })];
    const expected = [row(1, `${DAY}T07:00:00Z`, { mood: 4 }), row(9, `${DAY}T06:30:00.000Z`, { caffeine_mg: 90, drink: "Kaffee" })];
    expect(after(rows, move("07:30"))).toEqual(expected);
    // Brach es nach dem Anlegen ab, räumt der zweite Versuch nur noch auf.
    expect(after([...rows, expected[1]!], move("07:30"))).toEqual(expected);
  });

  test("nicht in die Zukunft, gemessen am Zeitpunkt des Tippens", () => {
    const rows = [row(1, `${DAY}T07:00:00Z`, { caffeine_mg: 90 })];
    expect(changes(rows, move("13:01"))).toEqual({ error: "Die Uhrzeit liegt in der Zukunft." });
    expect(after(rows, move("13:00"))[0]!.occurred_at).toBe(`${DAY}T12:00:00.000Z`);
  });

  test("in der doppelten Stunde im Herbst gilt die erste, in der fehlenden im Frühjahr geht es danach weiter", () => {
    const at = { at: "2026-11-01T12:00:00.000Z" };
    const autumn = row(1, "2026-10-25T10:00:00Z", { caffeine_mg: 90 });
    expect(after([autumn], move("02:30", { day: "2026-10-25", ...at }))[0]!.occurred_at).toBe("2026-10-25T00:30:00.000Z");
    const spring = row(1, "2026-03-29T10:00:00Z", { caffeine_mg: 90 });
    expect(after([spring], move("02:30", { day: "2026-03-29", ...at }))[0]!.occurred_at).toBe("2026-03-29T01:30:00.000Z");
  });
});

describe("Alkohol", () => {
  test("jedes Glas ist eine Zeile, eine eingetippte Summe ergänzt den Rest", () => {
    const rows = after([], input(1, "18:00", glass), input(2, "19:00", glass), input(3, "20:00", total(2.5)));
    expect(rows.map(({ alcohol_drinks }) => alcohol_drinks)).toEqual([1, 1, 0.5]);
  });
  test("weniger wird von hinten abgezogen", () => {
    const rows = [row(1, `${DAY}T18:00:00Z`, { alcohol_drinks: 1 }), row(2, `${DAY}T19:00:00Z`, { alcohol_drinks: 1, mood: 4 }), row(3, `${DAY}T20:00:00Z`, { alcohol_drinks: 0.5 })];
    expect(after(rows, input(9, "21:00", total(1.2)))).toEqual([rows[0], { ...rows[1], alcohol_drinks: 0.2 }]);
  });
  test("0 ist eine Angabe, leer löscht sie", () => {
    const rows = [row(1, `${DAY}T18:00:00Z`, { alcohol_drinks: 1 }), row(2, `${DAY}T19:00:00Z`, { alcohol_drinks: 1 })];
    expect(after(rows, input(9, "21:00", total(0)))).toEqual([row(1, `${DAY}T18:00:00Z`, { alcohol_drinks: 0 })]);
    expect(alcohol(after([], input(9, "21:00", total(0))))).toBe(0);
    expect(after(rows, input(9, "21:00", total(null)))).toEqual([]);
  });
});

describe("Notiz und eigene Felder gibt es einmal am Tag", () => {
  const note = (number: number, text: string) => input(number, "12:00", { kind: "note", text });
  test("die Notiz ersetzt alle bisherigen, leer entfernt sie", () => {
    const rows = [row(1, `${DAY}T07:00:00Z`, { note: "alt", mood: 4 }), row(2, `${DAY}T08:00:00Z`, { note: "neuer" })];
    expect(after(rows, note(9, "alles zusammen"))).toEqual([row(1, `${DAY}T07:00:00Z`, { mood: 4 }), row(2, `${DAY}T08:00:00Z`, { note: "alles zusammen" })]);
    expect(after(rows, note(9, ""))).toEqual([row(1, `${DAY}T07:00:00Z`, { mood: 4 })]);
    expect(after([], note(9, "neu"))).toEqual([row(9, `${DAY}T12:00:00.000Z`, { note: "neu" })]);
  });
  test("geschrieben wird vor dem Leeren, damit beim Abbruch nichts verloren geht", () => {
    const rows = [row(1, `${DAY}T07:00:00Z`, { note: "alt" }), row(2, `${DAY}T08:00:00Z`, { note: "neuer" })];
    expect(changes(rows, note(9, "zusammen"))).toEqual([{ update: id(2), values: { note: "zusammen" } }, { remove: id(1) }]);
  });
  test("ein Feld lässt die anderen stehen", () => {
    const field = (value: number | boolean | null, of = SCREEN) => input(9, "12:00", { kind: "field", field: of, value });
    const rows = [row(1, `${DAY}T07:00:00Z`, { custom: { [SAUNA]: true, [SCREEN]: 2 } }), row(2, `${DAY}T08:00:00Z`, { custom: { [SCREEN]: 3 } })];
    expect(after(rows, field(4.5))).toEqual([row(1, `${DAY}T07:00:00Z`, { custom: { [SAUNA]: true } }), row(2, `${DAY}T08:00:00Z`, { custom: { [SCREEN]: 4.5 } })]);
    expect(after(rows, field(null))).toEqual([row(1, `${DAY}T07:00:00Z`, { custom: { [SAUNA]: true } })]);
    expect(stateOf(after(rows, field(false, SAUNA)), DAY).custom).toEqual({ [SAUNA]: false, [SCREEN]: 3 });
  });
});

test("alles zweimal gesendet ergibt dasselbe wie einmal, jede Eingabe für sich und alle zusammen noch einmal", () => {
  const old = [row(90, `${DAY}T05:00:00Z`, { mood: 5, stress: 1, caffeine_mg: 70, alcohol_drinks: 2, note: "alt", custom: { [SCREEN]: 1 } }), row(91, `${DAY}T05:30:00Z`, { note: "zweite", breathing_minutes: 3 })];
  const inputs = [
    input(1, "07:10", rate(4)), input(2, "07:15", rate(3)), input(3, "07:20", coffee()), input(4, "09:00", rate(2)), input(5, "09:30", { kind: "time", target: id(90), what: "caffeine_mg", time: "06:30" }),
    input(6, "10:00", glass), input(7, "10:01", total(0.5)), input(8, "10:02", total(4)), input(9, "10:03", { kind: "amount", target: id(3), what: "caffeine_mg", amount: 100 }),
    input(10, "10:04", { kind: "time", target: id(3), what: "caffeine_mg", time: "08:00" }), input(11, "10:05", { kind: "note", text: "neu" }), input(12, "10:06", { kind: "field", field: SCREEN, value: 3 }),
    input(13, "10:07", { kind: "rate", scale: "stress", value: null }), input(14, "10:08", { kind: "amount", target: id(91), what: "breathing_minutes", amount: null }), input(15, "10:30", rate(null)),
  ];
  let once = old;
  for (const one of inputs) {
    const next = applied(once, one);
    expect(applied(next, one), JSON.stringify(one)).toEqual(next);
    once = next;
  }
  // Wie bei einer Seite, die den neuen Stand schon hat und die Eingaben trotzdem noch einmal darüberlegt.
  expect(stateOf(after(once, ...inputs), DAY)).toEqual(stateOf(once, DAY));
});

describe("Prüfung", () => {
  const NOW = new Date(`${DAY}T12:00:00Z`);
  const parse = (change: object, now = NOW) => parseInput({ id: id(1), day: DAY, at: `${DAY}T12:00:00.000Z`, timeZone: "Europe/Berlin", ...change }, fields, now);

  test("getippte Zahlen werden gedeutet, und das Ergebnis besteht die Prüfung noch einmal", () => {
    const cases: [object, object][] = [
      [{ kind: "rate", scale: "stress", value: 5 }, { value: 5 }], [{ kind: "rate", scale: "mood", value: null }, { value: null }],
      [{ kind: "add", what: "caffeine_mg", amount: "80", drink: "  Tee  " }, { amount: 80, drink: "Tee" }], [{ kind: "add", what: "alcohol_drinks", amount: 1, drink: "Bier" }, { amount: 1, drink: null }],
      [{ kind: "total", amount: "0,5" }, { amount: 0.5 }], [{ kind: "total", amount: " " }, { amount: null }],
      [{ kind: "amount", target: id(2), what: "meditation_minutes", amount: "20" }, { amount: 20 }], [{ kind: "time", target: id(2), what: "caffeine_mg", time: "08:05" }, { time: "08:05" }],
      [{ kind: "note", text: " Zeile 1\nZeile 2 " }, { text: "Zeile 1\nZeile 2" }], [{ kind: "field", field: SCREEN, value: "−3,5" }, { value: -3.5 }], [{ kind: "field", field: SAUNA, value: false }, { value: false }],
    ];
    for (const [raw, expected] of cases) {
      const first = parse(raw);
      expect(first).toMatchObject({ input: { id: id(1), day: DAY, ...expected } });
      expect("input" in first && parse(first.input)).toEqual(first);
    }
  });

  test("Unbekanntes wird nicht übernommen", () => {
    expect(parse({ kind: "note", text: "x", person_id: id(7), occurred_at: "2020-01-01" })).toEqual({ input: { id: id(1), day: DAY, at: `${DAY}T12:00:00.000Z`, timeZone: "Europe/Berlin", kind: "note", text: "x" } });
  });

  test.each([
    ["keine Angaben", { kind: undefined }, "Lade die Seite neu"], ["unbekannte Art", { kind: "delete" }, "Lade die Seite neu"], ["Kennung", { kind: "note", text: "x", id: "1" }, "Lade die Seite neu"],
    ["Zeitzone", { kind: "note", text: "x", timeZone: "Mond" }, "Zeitzone"], ["kein Zeitpunkt", { kind: "note", text: "x", at: "gestern" }, "Lade die Seite neu"],
    ["ungültiger Tag", { kind: "note", text: "x", day: "2026-02-30" }, "Lade die Seite neu"], ["Tag als Zahl", { kind: "note", text: "x", day: 5 }, "Lade die Seite neu"], ["Tag vor 2000", { kind: "note", text: "x", day: "1999-12-31" }, "zu weit zurück"],
    ["Uhr geht vor", { kind: "note", text: "x", at: `${DAY}T12:05:01.000Z` }, "Uhr"], ["Tag in der Zukunft", { kind: "note", text: "x", day: "2026-01-16" }, "Zukunft"],
    ["Stufe 0", { kind: "rate", scale: "mood", value: 0 }, "Stimmung: Wähl eine Stufe"], ["Stufe als Text", { kind: "rate", scale: "mood", value: "4" }, "Stimmung"], ["unbekannte Stufe", { kind: "rate", scale: "note", value: 4 }, "Lade die Seite neu"],
    ["halbes Milligramm", { kind: "add", what: "caffeine_mg", amount: "1,5" }, "Koffein: Gib eine ganze Zahl von 0 bis 2.000 ein."], ["zu viel Koffein", { kind: "add", what: "caffeine_mg", amount: 2001 }, "Koffein"], ["Tausenderpunkt", { kind: "add", what: "caffeine_mg", amount: "1.000" }, "Koffein"],
    ["nichts hinzugefügt", { kind: "add", what: "caffeine_mg", amount: "" }, "Koffein"], ["fremde Spalte", { kind: "add", what: "note", amount: 1 }, "Lade die Seite neu"], ["langer Getränkename", { kind: "add", what: "caffeine_mg", amount: 1, drink: "x".repeat(41) }, "Name"],
    ["zu viel Alkohol", { kind: "total", amount: "51" }, "Alkohol"], ["negativ", { kind: "total", amount: -1 }, "Alkohol"], ["riesige Zahl", { kind: "total", amount: 1e30 }, "Alkohol"], ["keine Zahl", { kind: "total", amount: NaN }, "Alkohol"], ["Liste", { kind: "total", amount: [1] }, "Alkohol"],
    ["0 Minuten", { kind: "amount", target: id(2), what: "breathing_minutes", amount: 0 }, "Atemübung: Gib eine ganze Zahl von 1 bis 240 ein."], ["fremdes Ziel", { kind: "amount", target: "1", what: "breathing_minutes", amount: 1 }, "Lade die Seite neu"], ["Menge in anderer Spalte", { kind: "amount", target: id(2), what: "alcohol_drinks", amount: 1 }, "Lade die Seite neu"],
    ["Uhrzeit 24:00", { kind: "time", target: id(2), what: "caffeine_mg", time: "24:00" }, "Uhrzeit"], ["leere Uhrzeit", { kind: "time", target: id(2), what: "caffeine_mg", time: "" }, "Uhrzeit"],
    ["zu lange Notiz", { kind: "note", text: "x".repeat(2001) }, "Die Notiz ist zu lang. Möglich sind 2000 Zeichen."], ["unbekanntes Feld", { kind: "field", field: id(5), value: 1 }, "Feld gibt es nicht mehr"], ["Zahl statt Ja oder Nein", { kind: "field", field: SAUNA, value: 1 }, "Sauna: Wähl Ja oder Nein."], ["Ja statt Zahl", { kind: "field", field: SCREEN, value: true }, "Bildschirmzeit"],
  ])("abgelehnt: %s", (_, change, message) => {
    expect(parse(change)).toEqual({ error: expect.stringContaining(message) });
  });

  test("nach einer Reise nach Westen lässt sich am Tag von „morgen“ nichts eintragen, aber entfernen und berichtigen", () => {
    const tomorrow = { id: id(1), day: "2026-01-16", at: `${DAY}T12:00:00.000Z`, timeZone: "Europe/Berlin" };
    for (const change of [rate(4), coffee(), total(1), { kind: "note", text: "x" }]) expect(parseInput({ ...tomorrow, ...change }, fields, NOW)).toEqual({ error: "Der Tag liegt in der Zukunft." });
    for (const change of [rate(null), total(null), { kind: "note", text: "" }, { kind: "field", field: SAUNA, value: null }, { kind: "amount", target: id(2), what: "caffeine_mg", amount: null }, { kind: "time", target: id(2), what: "caffeine_mg", time: "07:00" }])
      expect(parseInput({ ...tomorrow, ...change }, fields, NOW)).toHaveProperty("input");
  });

  test("ein Zeitpunkt vor dem Jahr 2000 kommt nicht durch, sonst gälte jeder Tag danach als vergangen", () => {
    for (const at of ["0999-01-01T00:00:00Z", "-002999-01-01T00:00:00Z"]) expect(parseInput({ id: id(1), day: "8000-05-05", at, timeZone: "Europe/Berlin", ...coffee() }, fields, NOW)).toHaveProperty("error");
  });

  test("die neue Kennung darf nicht die der Zeile sein, sonst ginge das Getränk beim Umziehen verloren", () => {
    expect(parseInput({ id: id(1), day: DAY, at: `${DAY}T07:10:00.000Z`, timeZone: "Europe/Berlin", kind: "time", target: id(1), what: "caffeine_mg", time: "07:00" }, fields, NOW)).toHaveProperty("error");
  });

  test.each([null, "text", 5, []])("abgelehnt: %j statt einer Eingabe", (raw) => expect(parseInput(raw, fields, NOW)).toEqual({ error: expect.stringContaining("Lade die Seite neu") }));

  test("fünf Minuten Spielraum für die Uhr des Geräts, die Notiz zählt Zeichen und nicht Bausteine", () => {
    expect(parse({ kind: "note", text: "🙂".repeat(2000), at: `${DAY}T12:05:00.000Z` })).toHaveProperty("input");
  });
});
