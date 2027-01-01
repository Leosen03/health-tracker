import { describe, expect, test } from "vitest";
import { type DayValue, type Values, judge, pullOf, shiftDay, unusual } from "./rechnen";

const TODAY = "2026-12-26";
const YESTERDAY = "2026-12-25";
const none: Values = { sleep: [], pulse: [], hrv: [], steps: [] };

/** Werte an aufeinanderfolgenden Tagen, der letzte steht am Tag `last`. */
const run = (values: (number | null)[], last = YESTERDAY): DayValue[] =>
  values.flatMap((value, index) => (value === null ? [] : [{ day: shiftDay(last, index - values.length + 1), value }]));
const before = (count: number, value: number, latest: number | null) => run([...Array<number>(count).fill(value), latest]);
/** Schlaf, Ruhepuls und HRV mit `count` gleichen Tagen davor. */
const usual = (count: number, [sleep, pulse, hrv]: [number | null, number | null, number | null]): Values =>
  ({ ...none, sleep: before(count, 420, sleep), pulse: before(count, 55, pulse), hrv: before(count, 60, hrv) });
const recoveryOf = (values: Values, today = TODAY) => judge(values, today)!.recovery;

test("ohne Daten gibt es nichts zu zeigen", () => {
  expect(judge(none, TODAY)).toBeNull();
});

describe("wann die Erholung erscheint", () => {
  test("mit 13 Vergleichstagen noch nicht, aber der 14. Tag ist da", () => {
    expect(recoveryOf(usual(13, [420, 55, 60]))).toEqual({ state: "collecting", days: 14 });
  });

  test("mit 14 Vergleichstagen", () => {
    expect(recoveryOf(usual(14, [420, 55, 60]))).toEqual({ state: "rated", level: "normal" });
  });

  test("am ersten Tag ist einer von 14 Tagen da", () => {
    expect(recoveryOf(usual(0, [420, 55, 60]))).toEqual({ state: "collecting", days: 1 });
  });

  test("gezählt wird, bis zwei der drei Werte genug Tage haben", () => {
    const values = { ...usual(20, [420, 55, 60]), pulse: run([55, 55, 55]), hrv: run([60, 60]) };
    expect(recoveryOf(values)).toEqual({ state: "collecting", days: 3 });
    expect(recoveryOf({ ...values, pulse: before(14, 55, 55) })).toEqual({ state: "rated", level: "normal" });
  });

  test("Lücken zählen nicht als Tage", () => {
    const gaps = [...Array.from({ length: 26 }, (_, index) => (index % 2 ? 420 : null)), 420];
    expect(recoveryOf({ ...none, sleep: run(gaps), pulse: run(gaps.map((v) => v && 55)) })).toEqual({ state: "collecting", days: 14 });
  });

  test("Tage, die länger als 30 Tage zurückliegen, zählen nicht", () => {
    const old = { ...none, sleep: [...run(Array(20).fill(420), "2026-11-20"), ...run([420])], pulse: [...run(Array(20).fill(55), "2026-11-20"), ...run([55])] };
    expect(recoveryOf(old)).toEqual({ state: "collecting", days: 1 });
  });

  test("nur Schritte reichen nicht", () => {
    expect(recoveryOf({ ...none, steps: before(20, 8000, 8000) })).toEqual({ state: "collecting", days: 0 });
  });

  test("mit nur einem der drei Werte wird nicht bewertet", () => {
    expect(recoveryOf(usual(20, [500, null, null]))).toEqual({ state: "tooFew" });
  });

  test("ein fehlender Wert zählt nicht mit", () => {
    expect(recoveryOf(usual(20, [500, 55, null]))).toEqual({ state: "rated", level: "good" });
  });

  test("ältere Werte als von gestern werden gezeigt, aber nicht bewertet", () => {
    const values = usual(20, [420, 55, 60]);
    expect(recoveryOf(values, "2026-12-26")).toEqual({ state: "rated", level: "normal" });
    expect(recoveryOf(values, "2026-12-27")).toEqual({ state: "old" });
    expect(judge(values, "2026-12-27")!.day).toBe(YESTERDAY);
  });
});

describe("die Stufe", () => {
  test.each([
    ["alles wie sonst", [420, 55, 60], "normal"],
    ["länger geschlafen", [480, 55, 60], "good"],
    ["kürzer geschlafen", [360, 55, 60], "low"],
    ["niedriger Ruhepuls ist besser", [420, 50, 60], "good"],
    ["hoher Ruhepuls ist schlechter", [420, 60, 60], "low"],
    ["hohe HRV ist besser", [420, 55, 70], "good"],
    ["niedrige HRV ist schlechter", [420, 55, 50], "low"],
    ["eins besser, eins schlechter", [480, 60, 60], "normal"],
    ["zwei besser, eins schlechter", [480, 50, 50], "good"],
    ["eins besser, zwei schlechter", [480, 60, 50], "low"],
  ] as const)("%s", (_, values, level) => {
    expect(recoveryOf(usual(20, [...values]))).toEqual({ state: "rated", level });
  });

  test("bei immer gleichen Werten gilt ein Mindestabstand", () => {
    for (const [values, level] of [[[434, 55, 60], "normal"], [[435, 55, 60], "good"], [[420, 55.9, 60], "normal"], [[420, 56, 60], "low"], [[420, 55, 62.9], "normal"], [[420, 55, 63], "good"]] as const) {
      expect(recoveryOf(usual(20, [...values])), String(values)).toEqual({ state: "rated", level });
    }
  });

  test("wer stark schwankt, braucht einen größeren Abstand", () => {
    // Schnitt 420, Standardabweichung gut 61: Die Grenze liegt bei etwa 77 Minuten.
    const swinging = [...Array.from({ length: 20 }, (_, index) => (index % 2 ? 360 : 480))];
    const at = (sleep: number) => recoveryOf({ ...usual(20, [null, 55, 60]), sleep: run([...swinging, sleep]) });
    expect(at(490)).toEqual({ state: "rated", level: "normal" });
    expect(at(500)).toEqual({ state: "rated", level: "good" });
  });

  test("der bewertete Tag zählt nicht zu seinem eigenen Schnitt", () => {
    expect(judge(usual(14, [840, 55, 60]), TODAY)!.sleep.usual!.average).toBe(420);
  });
});

describe("ungewöhnliche Werte", () => {
  const of = (values: Values, today = TODAY) => unusual(judge(values, today)!);

  test.each([
    ["alles wie sonst", [420, 55, 60], []],
    ["nur einer, und nicht sehr weit weg", [370, 55, 60], []],
    ["einer weit weg, einer knapp daneben", [370, 57, 60], []],
    ["nur einer, aber sehr weit weg", [300, 55, 60], ["sleep"]],
    ["einer sehr weit weg, einer knapp daneben", [300, 57, 60], ["sleep"]],
    ["einer sehr weit weg, einer weit weg", [300, 58, 60], ["sleep", "pulse"]],
    ["zwei schlechter", [300, 60, 60], ["sleep", "pulse"]],
    ["zwei besser", [540, 55, 75], ["sleep", "hrv"]],
    ["in verschiedene Richtungen", [420, 48, 45], ["pulse", "hrv"]],
    ["alle drei", [300, 65, 40], ["sleep", "pulse", "hrv"]],
    ["ein fehlender Wert zählt nicht", [370, null, 60], []],
    ["einer reicht, auch wenn die anderen fehlen", [null, 65, null], ["pulse"]],
    ["zwei reichen, auch wenn der dritte fehlt", [300, 65, null], ["sleep", "pulse"]],
  ] as const)("%s", (_, values, names) => {
    expect(of(usual(20, [...values]))).toEqual(names);
  });

  test("bei immer gleichen Werten gilt ein Mindestabstand", () => {
    expect(of(usual(20, [376, 58, 60]))).toEqual([]);
    expect(of(usual(20, [375, 58, 60]))).toEqual(["sleep", "pulse"]);
    expect(of(usual(20, [420, 57.9, 69]))).toEqual([]);
    expect(of(usual(20, [420, 58, 69]))).toEqual(["pulse", "hrv"]);
  });

  test.each([
    ["sleep", [361, 360, 480, 479]],
    ["pulse", [51.1, 51, 59, 58.9]],
    ["hrv", [48.1, 48, 72, 71.9]],
  ] as const)("allein gilt ein größerer Mindestabstand, nach unten und oben: %s", (name, [nearLow, low, high, nearHigh]) => {
    const at = (value: number) => of({ ...usual(20, [420, 55, 60]), [name]: before(20, { sleep: 420, pulse: 55, hrv: 60 }[name], value) });
    expect([nearLow, low, high, nearHigh].map(at)).toEqual([[], [name], [name], []]);
  });

  test("wer stark schwankt, braucht zwei Standardabweichungen, allein drei", () => {
    // Schnitt 420, Standardabweichung gut 61: Die Grenzen liegen bei etwa 123 und 185 Minuten.
    const swinging = Array.from({ length: 20 }, (_, index) => (index % 2 ? 360 : 480));
    const at = (sleep: number, pulse: number) => of({ ...usual(20, [null, pulse, 60]), sleep: run([...swinging, sleep]) });
    expect(at(300, 58)).toEqual([]);
    expect(at(295, 58)).toEqual(["sleep", "pulse"]);
    expect(at(236, 55)).toEqual([]);
    expect(at(235, 55)).toEqual(["sleep"]);
  });

  test("Schritte zählen nicht mit", () => {
    expect(of({ ...usual(20, [420, 55, 60]), steps: before(20, 8000, 100) })).toEqual([]);
  });

  test("ohne 14 Vergleichstage und bei alten Werten gibt es keinen Hinweis", () => {
    expect(of(usual(13, [300, 65, 40]))).toEqual([]);
    expect(of(usual(14, [300, 65, 40]))).toHaveLength(3);
    expect(of(usual(20, [300, 65, 40]), "2026-12-27")).toEqual([]);
    expect(of(usual(13, [300, 55, 60]))).toEqual([]);
    expect(of(usual(14, [300, 55, 60]))).toEqual(["sleep"]);
    expect(of(usual(20, [300, 55, 60]), "2026-12-27")).toEqual([]);
  });
});

describe("Tage", () => {
  test("über Monat, Jahr, Schalttag und Zeitumstellung hinweg", () => {
    expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDay("2028-03-01", -1)).toBe("2028-02-29");
    expect(shiftDay("2026-03-30", -1)).toBe("2026-03-29");
    expect(shiftDay("2026-10-26", -2)).toBe("2026-10-24");
  });

  test.each(["2026-03-30", "2026-10-26", "2027-01-01"])("gestern bleibt gestern: %s", (today) => {
    const last = shiftDay(today, -1);
    const values = { ...none, sleep: run([...Array(14).fill(420), 420], last), pulse: run([...Array(14).fill(55), 55], last) };
    expect(judge(values, today)).toMatchObject({ day: last, recovery: { state: "rated" } });
  });

  test("Tage in der Zukunft werden übergangen", () => {
    expect(judge({ ...none, steps: [{ day: "2026-12-28", value: 9 }, { day: YESTERDAY, value: 8000 }] }, TODAY)).toMatchObject({ day: YESTERDAY, steps: { value: 8000 } });
  });

  test("der Verlauf hat 30 Plätze, Lücken bleiben leer", () => {
    const { history, value } = judge({ ...none, sleep: run([400, null, 420]) }, TODAY)!.sleep;
    expect(value).toBe(420);
    expect(history).toHaveLength(30);
    expect(history.slice(-3)).toEqual([null, 400, null]);
  });
});

test("die Form dehnt sich bei besseren Werten aus und zieht sich bei schlechteren zusammen", () => {
  const { sleep, pulse, hrv } = judge(usual(20, [900, 70, null]), TODAY)!;
  expect(pullOf("sleep", sleep)).toBe(1);
  expect(pullOf("pulse", pulse)).toBe(-1);
  expect(pullOf("hrv", hrv)).toBe(0);
});
