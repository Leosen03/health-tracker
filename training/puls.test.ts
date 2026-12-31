import { expect, test } from "vitest";
import { averageOf, isPulse, kcalOf, piecesOf, pulseOf, zonesOf } from "./puls";

// Alles erfunden.
const FROM = Date.parse("2026-01-15T17:00:00Z");
const every = (step: number, seconds: number, beats = (at: number) => 100 + (at % 20)) =>
  Array.from({ length: Math.floor(seconds / step) }, (_, index) => ({ start: FROM + index * step * 1000, value: beats(index * step) }));

test("nimmt nur Messungen im Training und fasst sie zusammen", () => {
  const samples = [{ start: FROM - 1000, value: 200 }, ...every(5, 3600, (at) => (at === 1800 ? 171.6 : 120)), { start: FROM + 3_600_000, value: 210 }];
  const pulse = pulseOf(samples, FROM, 3600)!;
  expect(pulse.highest).toBe(172);
  expect(pulse.points).toContainEqual([1800, 172]);
  expect(pulse.points).toHaveLength(300);
  expect(pulse.points[0]).toEqual([0, 120]);
  expect(pulse.points.at(-1)![0]).toBe(3588);
  expect(averageOf(pulse.points)).toBe(120);
  expect(isPulse(pulse)).toBe(true);
});

test("ohne Training auf der Uhr gibt es keine Kurve", () => {
  expect(pulseOf(every(300, 3600), FROM, 3600)).toBeNull();
  expect(pulseOf([], FROM, 3600)).toBeNull();
  expect(pulseOf(every(5, 30), FROM, 30)).toBeNull();
  // Zwölf Stunden bleiben unter der Grenze.
  expect(pulseOf(every(5, 43_200), FROM, 43_200)!.points.length).toBeLessThanOrEqual(300);
});

test("Lücken bleiben Lücken und zählen in keinem Bereich", () => {
  const { points } = pulseOf(every(5, 1200).filter(({ start }) => start < FROM + 300_000 || start >= FROM + 900_000), FROM, 1200, true)!;
  expect(piecesOf(points).map((piece) => piece.length)).toEqual([60, 60]);
  expect(zonesOf(points, 200).reduce((sum, { seconds }) => sum + seconds, 0)).toBe(600);
});

test("ein Training, das die Uhr nur zum Teil aufgezeichnet hat, bekommt keine Kurve", () => {
  // Der Lauf ging von 17:00 bis 17:30 und wurde erst um 17:45 eingetragen. Danach misst die Uhr nur noch alle fünf Minuten.
  const samples = [...every(5, 1800), ...every(300, 3600).filter(({ start }) => start >= FROM + 1_800_000)];
  expect(pulseOf(samples, FROM + 900_000, 1800)).toBeNull();
  expect(pulseOf(samples, FROM + 60_000, 1800)).not.toBeNull();
});

test("die Minuten stimmen auch, wenn die Uhr ungleichmäßig misst", () => {
  for (const steps of [[8], [7.5], [4, 9, 6, 5], [4, 6]]) for (const seconds of [1200, 1500, 2400, 3600]) {
    const samples = [];
    for (let at = 0, turn = 0; at < seconds; at += steps[turn++ % steps.length]!) samples.push({ start: FROM + at * 1000, value: at < seconds / 2 ? 100 : 180 });
    const { points } = pulseOf(samples, FROM, seconds)!;
    const [high, , low] = zonesOf(points, 180);
    expect(Math.abs(high!.seconds - seconds / 2), `${steps} ${seconds}`).toBeLessThan(20);
    expect(Math.abs(low!.seconds - seconds / 2), `${steps} ${seconds}`).toBeLessThan(20);
  }
});

test("Bereiche richten sich nach dem höchsten Puls", () => {
  const { points } = pulseOf(every(5, 600, (at) => (at < 200 ? 100 : at < 500 ? 140 : 170)), FROM, 600)!;
  expect(zonesOf(points, 200)).toEqual([{ zone: "high", from: 160, seconds: 100 }, { zone: "middle", from: 130, seconds: 300 }, { zone: "low", from: 0, seconds: 200 }]);
});

test("Kalorien zählen nur von der Uhr, anteilig am Rand, und nur wenn genug da ist", () => {
  const minute = (at: number, value = 6, watch = true) => ({ start: FROM + at * 60_000, end: FROM + (at + 1) * 60_000, value, watch });
  const hour = Array.from({ length: 60 }, (_, at) => minute(at));
  expect(kcalOf(hour, FROM, 3600)).toBe(360);
  // Eine halbe Minute steht vorn über, hinten fehlt eine halbe.
  expect(kcalOf(hour, FROM + 30_000, 3600)).toBe(357);
  expect(kcalOf([...hour, ...hour, minute(5, 90, false)], FROM, 3600)).toBe(360);
  expect(kcalOf(hour.slice(0, 55), FROM, 3600)).toBeNull();
  expect(kcalOf(hour.map((sample) => ({ ...sample, watch: false })), FROM, 3600)).toBeNull();
});

test("prüft, was der Import schickt", () => {
  const good = { highest: 150, points: Array.from({ length: 10 }, (_, index) => [index * 5, 140]) };
  expect(isPulse(good)).toBe(true);
  const point = (value: unknown) => ({ ...good, points: [...good.points.slice(0, 9), value] });
  for (const wrong of [null, {}, { ...good, highest: 301 }, { ...good, points: good.points.slice(1) }, point([45, 151]), point([40, 140]), point([45, 140.5]), point([45]), point("x"), { ...good, points: Array.from({ length: 301 }, (_, index) => [index, 140]) }]) expect(isPulse(wrong)).toBe(false);
});
