import { expect, test } from "vitest";
import { NIGHT_PACKET, packetsOf, sizeOf } from "./paket";
import type { ImportNight, ImportValue } from "./rechnen";
import type { Route } from "./strecken";

const night = (index: number, count: number): ImportNight => ({
  day: String(index), segments: Array.from({ length: count }, () => ({ start: String(index), end: String(index), phase: "core" })),
});
const value: ImportValue = { day: "2026-01-15", metric: "steps", value: 1 };

test("erst die Tageswerte, dann die Nächte, und keine Nacht wird geteilt", () => {
  const nights = Array.from({ length: 300 }, (_, index) => night(index, 37));
  const packets = packetsOf({ values: Array(2_001).fill(value), nights, routes: [] });
  expect(packets.map(sizeOf)).toEqual([2_000, 1, 4_477, 4_477, 2_146]);
  const starts = packets.flatMap((packet) => ("segments" in packet ? [new Set(packet.segments.map(({ start }) => start))] : []));
  expect(starts.reduce((sum, { size }) => sum + size, 0)).toBe(300);
  expect(Math.max(...packets.map(sizeOf))).toBeLessThanOrEqual(NIGHT_PACKET);
});

test("ohne Nächte oder ohne Werte entsteht kein leeres Paket", () => {
  expect(packetsOf({ values: [value], nights: [], routes: [] })).toEqual([{ values: [value] }]);
  expect(packetsOf({ values: [], nights: [], routes: [] })).toEqual([]);
});

test("die Läufe kommen zuletzt, höchstens hundert je Paket", () => {
  const route: Route = { startedAt: "2026-01-15T17:00:00.000Z", timeZone: "Europe/Berlin", seconds: 60, meters: 200, climb: null, points: [[0, 0, 0, 0], [0, 200, 200, 60]] };
  expect(packetsOf({ values: [value], nights: [], routes: Array.from({ length: 101 }, (_, index) => ({ ...route, startedAt: new Date(Date.UTC(2025, 0, 1 + index)).toISOString() })) }).map(sizeOf)).toEqual([1, 80, 21]);
  // Der Tag an der Grenze bleibt zusammen.
  const pair = Array.from({ length: 102 }, (_, index) => ({ ...route, startedAt: new Date(Date.UTC(2025, 0, 1 + Math.floor((index + 1) / 2))).toISOString() }));
  expect(packetsOf({ values: [], nights: [], routes: pair }).map(sizeOf)).toEqual([79, 23]);
});
