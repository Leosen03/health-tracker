import { expect, test } from "vitest";
import { shiftDay } from "./rechnen";
import { HISTORY, type StoredHour, dialOf, hourAt, onePerDay, pulseByDay, scaleOf, tilesOf } from "./tag-rechnen";

const DAY = "2026-01-31";
const row = (metric: string, hour: number, total: number, more: Partial<StoredHour> = {}): StoredHour => ({ metric, day: DAY, hour, source: "apple", total, minimum: total, average: total, maximum: total, ...more });

test("je Messwert und Tag zählt nur eine Quelle, von Hand vor Apple vor Garmin", () => {
  const rows = [row("heart_rate", 8, 60, { source: "garmin" }), row("heart_rate", 9, 70), row("active_kcal", 9, 5, { source: "garmin" }), row("vo2max", 24, 40), row("vo2max", 24, 41, { source: "manual" })];
  expect(onePerDay(rows).map(({ metric, source }) => `${metric} ${source}`)).toEqual(["heart_rate apple", "active_kcal garmin", "vo2max manual"]);
});

test("der Ring hat immer 24 Stunden, und eine Stunde ohne Wert bleibt leer", () => {
  const dial = dialOf([row("heart_rate", 0, 500, { minimum: 48, average: 50, maximum: 55 }), row("active_kcal", 23, 12.5)]);
  expect(dial).toHaveLength(24);
  expect(dial[0]).toEqual({ hour: 0, pulse: { low: 48, high: 55, average: 50 }, kcal: null, km: null });
  expect(dial[1]).toEqual({ hour: 1, pulse: null, kcal: null, km: null });
  expect(dial[23]!.kcal).toBe(12.5);
});

test("die Skala umfasst alle Werte und ist nie zu eng", () => {
  const scale = (low: number, high: number) => scaleOf(dialOf([row("heart_rate", 1, 1, { minimum: low, maximum: high })]));
  expect(scale(48, 142)).toEqual([40, 160]);
  expect(scale(60, 60)).toEqual([40, 100]);
  expect(scale(40, 200)).toEqual([20, 200]);
});

test("findet die Stunde unter dem Finger, Mitternacht oben und im Uhrzeigersinn", () => {
  expect([hourAt(1, -100), hourAt(100, 1), hourAt(-1, 100), hourAt(-100, -1), hourAt(-1, -100)]).toEqual([0, 6, 12, 18, 23]);
  for (let hour = 0; hour < 24; hour++) {
    const angle = ((hour + 0.5) / 24) * 2 * Math.PI;
    expect(hourAt(Math.sin(angle) * 80, -Math.cos(angle) * 80)).toBe(hour);
  }
});

const past = (metric: string, count: number, value: (ago: number) => number) => Array.from({ length: count }, (_, index) => row(metric, 24, value(index + 1), { day: shiftDay(DAY, -index - 1) }));

test("Kacheln: üblicher Bereich erst ab 14 Tagen, und der Tag selbst zählt nicht mit", () => {
  const [thirteen] = tilesOf([row("active_kcal", 24, 9000), ...past("active_kcal", 13, () => 400)], new Map(), DAY);
  expect(thirteen).toMatchObject({ value: 9000, usual: null, missing: 1, last: null, sum: true });
  const [enough] = tilesOf([row("active_kcal", 24, 9000), ...past("active_kcal", 20, (ago) => (ago % 2 ? 400 : 500))], new Map(), DAY);
  expect(enough).toMatchObject({ value: 9000, usual: [400, 500], missing: 0 });
  expect(enough!.history).toHaveLength(HISTORY + 1);
  expect(enough!.history.slice(0, 8)).toEqual(Array(8).fill(null));
});

test("Kacheln: ohne Wert steht der letzte da, und ein Messwert ohne alles fehlt", () => {
  const tiles = tilesOf([row("vo2max", 24, 88, { day: shiftDay(DAY, -3), average: 44 }), row("vo2max", 24, 40, { day: shiftDay(DAY, -9) }), row("heart_rate", 24, 126)], new Map(), DAY);
  expect(tiles).toHaveLength(1);
  expect(tiles[0]).toMatchObject({ metric: "vo2max", value: null, last: { day: "2026-01-28", value: 44 } });
});

test("Puls im Schnitt: Jede Stunde zählt gleich, auch wenn die Uhr beim Training viel öfter misst", () => {
  const hours = Array.from({ length: 24 }, (_, hour) => (hour === 18 ? row("heart_rate", hour, 150 * 720, { average: 150 }) : row("heart_rate", hour, 65 * 12, { average: 65 })));
  const pulse = pulseByDay([...hours, row("heart_rate", 24, 9999, { average: 126 })]);
  expect(pulse.get(DAY)).toBeCloseTo(68.54, 2);
  expect(tilesOf([row("heart_rate", 24, 9999, { average: 126 })], pulse, DAY)[0]!.value).toBeCloseTo(68.54, 2);
});
