import { expect, test } from "vitest";
import { HEALTH_PACKET, NIGHT_PACKET, packetsOf, sizeOf } from "./paket";
import type { ImportNight, ImportValue } from "./rechnen";
import type { Route } from "./strecken";
import type { HealthDay, Hour } from "./stunden";

const night = (index: number, count: number): ImportNight => ({
  day: String(index), segments: Array.from({ length: count }, () => ({ start: String(index), end: String(index), phase: "core" })),
});
const value: ImportValue = { day: "2026-01-15", metric: "steps", value: 1 };

test("erst die Tageswerte, dann die Nächte, und keine Nacht wird geteilt", () => {
  const nights = Array.from({ length: 300 }, (_, index) => night(index, 37));
  const packets = packetsOf({ values: Array(5_001).fill(value), nights, routes: [], health: [] });
  expect(packets.map(sizeOf)).toEqual([5_000, 1, 4_477, 4_477, 2_146]);
  const starts = packets.flatMap((packet) => ("segments" in packet ? [new Set(packet.segments.map(({ start }) => start))] : []));
  expect(starts.reduce((sum, { size }) => sum + size, 0)).toBe(300);
  expect(Math.max(...packets.slice(2).map(sizeOf))).toBeLessThanOrEqual(NIGHT_PACKET);
});

test("ohne Nächte oder ohne Werte entsteht kein leeres Paket", () => {
  expect(packetsOf({ values: [value], nights: [], routes: [], health: [] })).toEqual([{ values: [value] }]);
  expect(packetsOf({ values: [], nights: [], routes: [], health: [] })).toEqual([]);
});

test("die Läufe kommen zuletzt, höchstens hundert je Paket", () => {
  const route: Route = { startedAt: "2026-01-15T17:00:00.000Z", timeZone: "Europe/Berlin", seconds: 60, meters: 200, climb: null, points: [[0, 0, 0, 0], [0, 200, 200, 60]] };
  expect(packetsOf({ values: [value], nights: [], routes: Array.from({ length: 101 }, (_, index) => ({ ...route, startedAt: new Date(Date.UTC(2025, 0, 1 + index)).toISOString() })), health: [] }).map(sizeOf)).toEqual([1, 80, 21]);
  // Der Tag an der Grenze bleibt zusammen.
  const pair = Array.from({ length: 102 }, (_, index) => ({ ...route, startedAt: new Date(Date.UTC(2025, 0, 1 + Math.floor((index + 1) / 2))).toISOString() }));
  expect(packetsOf({ values: [], nights: [], routes: pair, health: [] }).map(sizeOf)).toEqual([79, 23]);
});

test("die weiteren Messwerte: kein Tag wird geteilt, und auch das größte Paket bleibt unter einem Megabyte", () => {
  const long: Hour = [23, 86_400, 12_345_678.123, 123.456, 1234.567];
  const single = Array.from({ length: HEALTH_PACKET + 1 }, (): HealthDay => ({ metric: "walking_heart_rate", day: "2020-01-01", hours: [long] }));
  const packets = packetsOf({ values: [], nights: [], routes: [], health: single });
  expect(packets.reduce((sum, packet) => sum + sizeOf(packet), 0)).toBe(HEALTH_PACKET + 1);
  for (const packet of packets) expect(JSON.stringify({ person: crypto.randomUUID(), ...packet }).length).toBeLessThan(1_000_000);
  const hourly = Array.from({ length: 1_000 }, (): HealthDay => ({ metric: "heart_rate", day: "2026-01-01", hours: Array(24).fill([23, 1, 60, 60, 60]) }));
  expect(packetsOf({ values: [], nights: [], routes: [], health: hourly }).map(sizeOf)).toEqual([833 * 24, 167 * 24]);
});
