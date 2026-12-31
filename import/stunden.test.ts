import { expect, test } from "vitest";
import { hoursOf, healthMetrics } from "../empfang/messwerte";
import { phone, record, watch } from "../tests/support/export";
import { type HealthDay, collectHours, wholeDay } from "./stunden";
import { parseHealthDay } from "./stunden-pruefen";

/** Liest erfundene Zeilen so, wie es `readExport` tut. */
function read(records: string[], exported = "2026-07-20 09:00:00 +0200") {
  const tally = collectHours();
  for (const line of records) tally.add(line.slice(line.indexOf("<Record") + 7, line.lastIndexOf(">")));
  return tally.finish(` value="${exported}"`);
}
const at = (time: string, zone = "+0100") => `${time} ${zone}`;
const app = { name: "Lauf-App", device: "none" } as const;
const byMetric = (days: HealthDay[], metric: string) => days.filter((one) => one.metric === metric);

test("rechnet den Puls je Stunde zusammen", () => {
  expect(read([
    record("heart", at("2026-01-15 08:05:00"), at("2026-01-15 08:05:00"), 60),
    record("heart", at("2026-01-15 08:55:00"), at("2026-01-15 08:55:00"), 80),
    record("heart", at("2026-01-15 18:00:00"), at("2026-01-15 18:00:00"), 150),
  ])).toEqual([{ metric: "heart_rate", day: "2026-01-15", hours: [[8, 2, 140, 60, 80], [18, 1, 150, 150, 150]] }]);
});

test("rechnet Einheiten um und lässt Unmögliches, 0 und Unbekanntes weg", () => {
  const days = read([
    record("oxygen", at("2026-01-15 03:00:00"), at("2026-01-15 03:00:00"), 0.97),
    record("temperature", at("2026-01-15 00:30:00"), at("2026-01-15 06:30:00"), 35.4),
    record("vo2max", at("2026-01-15 09:00:00"), at("2026-01-15 09:00:00"), 44.1),
    record("heart", at("2026-01-15 08:00:00"), at("2026-01-15 08:00:00"), 900),
    record("kcal", at("2026-01-15 08:00:00"), at("2026-01-15 08:01:00"), 0),
    record("kcal", at("2026-01-15 09:00:00"), at("2026-01-15 09:01:00"), "abc"),
    record("distance", at("2026-01-15 09:00:00"), at("2026-01-15 09:01:00"), 1).replace('unit="km"', 'unit="Ellen"'),
    record("distance", at("2026-01-16 09:00:00"), at("2026-01-16 09:01:00"), 1).replace('unit="km"', 'unit="mi"'),
  ]);
  expect(days.map(({ metric, hours }) => [metric, hours[0]![2]])).toEqual([["distance_km", 1.609], ["oxygen_saturation", 97], ["wrist_temperature", 35.4], ["vo2max", 44.1]]);
});

test("Mengen: Die Uhr geht vor, das iPhone füllt nur Lücken, andere Apps und Doppeltes zählen nicht", () => {
  const line = record("kcal", at("2026-01-15 08:00:00"), at("2026-01-15 08:10:00"), 50);
  expect(read([
    line, line,
    record("kcal", at("2026-01-15 08:05:00"), at("2026-01-15 08:08:00"), 30, phone),
    record("kcal", at("2026-01-15 12:00:00"), at("2026-01-15 12:10:00"), 20, phone),
    record("kcal", at("2026-01-15 13:00:00"), at("2026-01-15 13:10:00"), 500, app),
  ])).toEqual([{ metric: "active_kcal", day: "2026-01-15", hours: [[8, 1, 50, 50, 50], [12, 1, 20, 20, 20]] }]);
});

test("fehlt das Gerät bei einer Messung, gilt was unter dem Namen schon stand, auch wenn es erst später kommt", () => {
  const bare = { ...watch, device: "none" } as const;
  for (const type of ["heart", "kcal"] as const) {
    const [day] = read([
      record(type, at("2026-01-15 08:00:00"), at("2026-01-15 08:01:00"), 60, bare),
      record(type, at("2026-01-15 09:00:00"), at("2026-01-15 09:01:00"), 70),
    ]);
    expect(day!.hours.map(([hour]) => hour)).toEqual([8, 9]);
  }
});

test("beide Zeitumstellungen: Im Frühling fehlt die Stunde 2, im Herbst zählt sie doppelt so lange", () => {
  const spring = read([0, 1, 2].map((hour) => record("heart", `2026-03-29 0${hour}:30:00 +0000`, `2026-03-29 0${hour}:30:00 +0000`, 60)));
  expect(spring).toEqual([{ metric: "heart_rate", day: "2026-03-29", hours: [[1, 1, 60, 60, 60], [3, 1, 60, 60, 60], [4, 1, 60, 60, 60]] }]);
  const autumn = read([0, 1, 2].map((hour) => record("heart", `2026-10-25 0${hour}:30:00 +0000`, `2026-10-25 0${hour}:30:00 +0000`, 60 + hour)), "2026-12-01 09:00:00 +0100");
  expect(autumn).toEqual([{ metric: "heart_rate", day: "2026-10-25", hours: [[2, 2, 121, 60, 61], [3, 1, 62, 62, 62]] }]);
});

test("der Tag des Exports fehlt, ein Jahr behält seine Stunden, ältere Tage bleiben als Ganzes", () => {
  const twice = (day: string) => [8, 20].map((hour) => record("heart", `${day} ${String(hour).padStart(2, "0")}:00:00 +0000`, `${day} ${String(hour).padStart(2, "0")}:00:00 +0000`, 50 + hour));
  const days = read(["2025-07-19", "2025-07-20", "2026-07-19", "2026-07-20", "1999-12-30"].flatMap(twice));
  expect(days.map(({ day, hours }) => [day, hours.map(([hour]) => hour)])).toEqual([["2025-07-19", [24]], ["2025-07-20", [10, 22]], ["2026-07-19", [10, 22]]]);
  expect(days[0]!.hours).toEqual([[24, 2, 128, 58, 70]]);
});

test("mehr als an einem Tag möglich ist, fällt weg", () => {
  expect(byMetric(read([0, 6, 12].map((hour) => record("exercise", at(`2026-01-15 ${String(hour).padStart(2, "0")}:00:00`), at(`2026-01-15 ${String(hour).padStart(2, "0")}:30:00`), 700))), "exercise_minutes")).toEqual([]);
});

test("rechnet genau wie der Empfang des Kurzbefehls", () => {
  // Uhr und iPhone zählen durcheinander, alles erfunden.
  const samples = Array.from({ length: 300 }, (_, index) => {
    const start = Date.parse("2026-01-14T23:00:00Z") + index * 280_000;
    return { start: new Date(start).toISOString(), end: new Date(start + (index % 7) * 60_000).toISOString(), value: String(1 + (index % 13)), unit: "kcal", source: index % 3 ? "Apple Watch von Test" : "iPhone von Test" };
  });
  const text = (time: string) => time.replace("T", " ").replace(".000Z", " +0000");
  const [imported] = read(samples.map(({ start, end, value }, index) => record("kcal", text(start), text(end), value, index % 3 ? watch : phone)));
  const { hours } = hoursOf(healthMetrics.find(({ metric }) => metric === "active_kcal")!, { day: "2026-01-15", timeZone: "Europe/Berlin", samples } as Parameters<typeof hoursOf>[1]);
  expect(imported!.hours).toEqual(hours.map(({ hour, samples: count, total, minimum, maximum }) => [hour, count, total, minimum, maximum]));
});

test("der Server nimmt an, was der Import baut, und lehnt Unmögliches ab", () => {
  const today = "2026-07-20";
  const good: HealthDay = { metric: "heart_rate", day: "2026-01-15", hours: [[8, 2, 140, 60, 80]] };
  expect(parseHealthDay(good, today)).toEqual(good);
  // Drittel lassen sich nicht glatt runden.
  for (const day of read(Array.from({ length: 90 }, (_, index) => record(index % 2 ? "distance" : "temperature", at(`2026-01-15 03:00:${String(index % 60).padStart(2, "0")}`), at(`2026-01-15 03:01:${String(index % 60).padStart(2, "0")}`), 30 + index / 77)))) expect(parseHealthDay(day, today), day.metric).toEqual(day.metric === "distance_km" ? null : day);
  const bad: unknown[] = [
    null, "x", {}, { ...good, metric: "steps" }, { ...good, metric: "__proto__" }, { ...good, day: "2026-02-30" }, { ...good, day: "1999-12-31" }, { ...good, day: "2026-07-21" }, { ...good, hours: [] }, { ...good, hours: "x" },
    ...[[-1, 2, 140, 60, 80], [25, 2, 140, 60, 80], [1.5, 2, 140, 60, 80], [8, 0, 0, 60, 80], [8, 2, 140, 80, 60], [8, 2, 500, 60, 80], [8, 2, 100, 60, 80], [8, 2, 140, 60, 900], [8, 2, 140, 0, 80], [8, 2, 140, 60], [8, 2, null, 60, 80], [8, 2, "140", 60, 80]].map((hour) => ({ ...good, hours: [hour] })),
    { ...good, hours: [good.hours[0], good.hours[0]] }, { ...good, hours: [good.hours[0], [24, 2, 140, 60, 80]] },
    { metric: "exercise_minutes", day: "2026-01-15", hours: [[8, 1, 1000, 1000, 1000], [9, 1, 1000, 1000, 1000]] },
  ];
  for (const one of bad) expect(parseHealthDay(one, today), JSON.stringify(one)).toBeNull();
});

test("der ganze Tag aus Stunden", () => {
  expect(wholeDay([[8, 2, 140, 60, 80], [18, 1, 150, 150, 150]])).toEqual([24, 3, 290, 60, 150]);
});
