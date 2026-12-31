import { expect, test } from "vitest";
import type { Values } from "../heute/rechnen";
import { type LoadWeek, compare, firstDay, loadWeeks, timeText } from "./belastung";
import { shift } from "./fortschritt";

// Alles erfunden. Der 18. März 2026 ist ein Mittwoch.
const TODAY = "2026-03-18";
const train = (day: string, minutes: number, program = "gym", time = "17:00:00") => ({ startedAt: `${day}T${time}Z`, timeZone: "Europe/Berlin", seconds: minutes * 60, program });
const none: Values = { sleep: [], pulse: [], hrv: [], steps: [] };

test("zwölf Wochen, die laufende zuletzt, Kraft und Laufen getrennt, leere Wochen sind 0", () => {
  const weeks = loadWeeks([train("2026-03-17", 60), train("2026-03-16", 30, "lauf"), train("2026-03-04", 45)], none, TODAY);
  expect(weeks).toHaveLength(12);
  expect(weeks.at(-1)).toMatchObject({ week: "2026-03-16", minutes: 90, strength: { count: 1, minutes: 60 }, runs: { count: 1, minutes: 30 }, feel: null });
  expect(weeks.slice(-3).map(({ minutes }) => minutes)).toEqual([45, 0, 90]);
});

test("es zählt der Tag am Ort: Sonntag nach Mitternacht ist schon Montag", () => {
  expect(loadWeeks([train("2026-03-15", 60, "gym", "23:30:00")], none, TODAY).at(-1)!.minutes).toBe(60);
});

test("der übliche Bereich braucht vier Wochen seit dem ersten Training und nimmt die gezeigte Woche nicht mit", () => {
  const list = [1, 2, 3].map((back) => train(shift("2026-03-16", -7 * back), 120));
  expect(loadWeeks(list, none, TODAY).at(-1)!.band).toBeNull();
  const weeks = loadWeeks([...list, train(shift("2026-03-16", -28), 120), train("2026-03-16", 300)], none, TODAY);
  expect(weeks.at(-1)!.band).toEqual({ low: 105, high: 150 });
  expect(compare(weeks.at(-1)!, true)).toEqual({ text: "Deutlich mehr als sonst", more: true });
});

test("eine laufende Woche ist nie einfach „weniger“", () => {
  const week = { minutes: 30, band: { low: 100, high: 140 } } as LoadWeek;
  expect(compare(week, true)!.text).toBe("Bisher weniger als in einer üblichen Woche");
  expect(compare(week, false)!.text).toBe("Weniger als sonst");
  expect(compare({ ...week, minutes: 120 }, true)!.text).toBe("Wie sonst");
  expect(compare({ ...week, minutes: 150 }, true)!.text).toBe("Mehr als sonst");
  expect(compare({ ...week, band: null }, true)).toBeNull();
});

test("die Erholung einer Woche braucht drei bewertete Tage", () => {
  const start = shift("2026-03-09", -40);
  const days = (value: (day: string, index: number) => number, until: string) => Array.from({ length: 60 }, (_, index) => shift(start, index)).filter((day) => day <= until).map((day, index) => ({ day, value: value(day, index) }));
  const bad = (from: string, until: string): Values => ({ ...none, sleep: days((day, index) => (day >= from ? 240 : 440 + (index % 3) * 10), until), pulse: days((day, index) => (day >= from ? 75 : 55 + (index % 3)), until) });
  expect(loadWeeks([], bad("2026-03-09", "2026-03-11"), TODAY).at(-2)!.feel).toBe("low");
  expect(loadWeeks([], bad("2026-03-09", "2026-03-10"), TODAY).at(-2)!.feel).toBeNull();
});

test("Zeiten in Worten und der erste gebrauchte Tag", () => {
  expect([0, 45, 60, 235, 59.7].map(timeText)).toEqual(["0 Min.", "45 Min.", "1 Std.", "3 Std. 55 Min.", "1 Std."]);
  expect(firstDay(TODAY)).toBe("2025-11-03");
});
