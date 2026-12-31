/** Sammelt die übrigen Messwerte aus dem Export je Stunde und je Tag, nach denselben Regeln wie der Kurzbefehl. */
import { localDay } from "../diagramme/zeitraum";
import { withoutOverlap } from "../empfang/luecken";
import { type HealthMetric, converter, healthMetrics } from "../empfang/messwerte";
import { shiftDay } from "../heute/rechnen";
import { type Device, TIME_ZONE, attribute, deviceOf, toTime } from "./rechnen";

/** Stunde, Anzahl, Summe, kleinster und größter Wert. Stunde 24 ist der ganze Tag. */
export type Hour = [hour: number, samples: number, total: number, minimum: number, maximum: number];
/** Entweder die einzelnen Stunden oder nur der ganze Tag. */
export type HealthDay = { metric: string; day: string; hours: Hour[] };

/** So viele Tage zurück behält ein Tag seine Stunden. Zehn Jahre je Stunde füllten fast die halbe Datenbank des Gratis-Tarifs. */
export const HOURLY_DAYS = 365;

const types: Record<string, string> = {
  HeartRate: "heart_rate", ActiveEnergyBurned: "active_kcal", AppleExerciseTime: "exercise_minutes", AppleStandTime: "stand_minutes",
  DistanceWalkingRunning: "distance_km", FlightsClimbed: "flights_climbed", OxygenSaturation: "oxygen_saturation", RespiratoryRate: "respiratory_rate",
  AppleSleepingWristTemperature: "wrist_temperature", VO2Max: "vo2max", WalkingHeartRateAverage: "walking_heart_rate",
};
const known = new Map(Object.entries(types).map(([type, metric]) => [`HKQuantityTypeIdentifier${type}`, healthMetrics.find((one) => one.metric === metric)!]));

type Origin = { device?: Device };
/** Mengen brauchen jede Messung bis zum Schluss, denn Uhr und iPhone zählen gleichzeitig. Als nackte Zahlen, sonst reicht der Speicher nicht für Jahre. */
type Amounts = { numbers: number[]; origins: { origin: Origin; device?: Device }[] };
type Averages = { origin: Origin; hours: Map<string, Hour>; last: string };

export function collectHours() {
  const placeOf = createPlaces();
  const origins = new Map<string, Origin>();
  const amounts = new Map<HealthMetric, Map<string, Amounts>>();
  const averages = new Map<HealthMetric, Map<Origin, Averages>>();
  // Die Schreibweise der Einheit ist in Millionen Zeilen dieselbe.
  const converters = new Map<string, ReturnType<typeof converter>>();

  return {
    /** `attributes` ist der Text zwischen „<Record“ und „>“. */
    add(attributes: string) {
      const metric = known.get(attribute(attributes, "type"));
      if (!metric) return;
      const [start, end] = [toTime(attribute(attributes, "startDate")), toTime(attribute(attributes, "endDate"))];
      const unit = attribute(attributes, "unit");
      const value = getOrAdd(converters, `${metric.unit} ${unit}`, () => converter(metric.unit, unit))?.(Number(attribute(attributes, "value") || NaN));
      if (!(end >= start) || value === undefined || !(value >= metric.min && value <= metric.max && value > 0)) return;

      const name = attribute(attributes, "sourceName");
      const origin = getOrAdd(origins, name, (): Origin => ({}));
      const device = deviceOf(attribute(attributes, "device"));
      // Das Gerät steht nicht bei jeder Messung. Dann gilt, was unter demselben Namen schon einmal stand.
      origin.device ??= device;
      const { day, hour } = placeOf(start);
      if (metric.sum) {
        const list = getOrAdd(getOrAdd(amounts, metric, () => new Map<string, Amounts>()), day, (): Amounts => ({ numbers: [], origins: [] }));
        list.numbers.push(start, end, value);
        list.origins.push(device && device !== origin.device ? { origin, device } : sameOrigin(origin));
        return;
      }
      const list = getOrAdd(getOrAdd(averages, metric, () => new Map<Origin, Averages>()), origin, (): Averages => ({ origin, hours: new Map(), last: "" }));
      const key = `${start} ${end} ${value}`;
      if (key === list.last) return;
      list.last = key;
      addTo(list.hours, `${day} ${hour}`, hour, value);
    },

    /** Der Tag des Exports ist noch nicht vorbei und fehlt deshalb. Sortiert nach Messwert und Tag. */
    finish(exported: string): HealthDay[] {
      const time = toTime(attribute(exported, "value"));
      const today = localDay(new Date(Number.isNaN(time) ? Date.now() : time), TIME_ZONE);
      const hourly = shiftDay(today, -HOURLY_DAYS);
      return healthMetrics.flatMap((metric) => {
        const days = metric.sum ? sums(amounts.get(metric)) : merged(averages.get(metric));
        return [...days].filter(([day]) => day < today && day >= "2000-01-01").sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([day, hours]) => {
          const whole = wholeDay(hours);
          // Mehr als an einem Tag möglich ist, wäre ein Fehler in der Datei.
          if (metric.sum && whole[2] > metric.max) return [];
          return { metric: metric.metric, day, hours: (day >= hourly ? hours.sort((a, b) => a[0] - b[0]) : [whole]).map(rounded) };
        });
      });
    },
  };
}

/** Den ganzen Tag aus den Stunden. Dieselbe Rechnung macht die Datenbank beim Kurzbefehl. */
export const wholeDay = (hours: Hour[]): Hour => hours.reduce<Hour>(([, samples, total, minimum, maximum], hour) => [24, samples + hour[1], total + hour[2], Math.min(minimum, hour[3]), Math.max(maximum, hour[4])], [24, 0, 0, Infinity, -Infinity]);

const shared = new WeakMap<Origin, { origin: Origin }>();
function sameOrigin(origin: Origin) {
  let one = shared.get(origin);
  if (!one) shared.set(origin, (one = { origin }));
  return one;
}

function getOrAdd<Key, Value>(map: Map<Key, Value>, key: Key, create: () => Value) {
  if (!map.has(key)) map.set(key, create());
  return map.get(key)!;
}

function addTo(hours: Map<string, Hour>, key: string, hour: number, value: number) {
  const before = hours.get(key);
  if (!before) return void hours.set(key, [hour, 1, value, value, value]);
  before[1] += 1;
  before[2] += value;
  before[3] = Math.min(before[3], value);
  before[4] = Math.max(before[4], value);
}

function sums(days: Map<string, Amounts> = new Map()) {
  const placeOf = createPlaces();
  const result = new Map<string, Hour[]>();
  for (const [day, { numbers, origins }] of days) {
    const seen = new Set<string>();
    const list = origins.flatMap(({ origin, device = origin.device }: { origin: Origin; device?: Device }, index) => {
      const [start, end, value] = [numbers[index * 3]!, numbers[index * 3 + 1]!, numbers[index * 3 + 2]!];
      const key = `${start} ${end} ${value} ${device}`;
      if (!device || seen.has(key)) return [];
      seen.add(key);
      return { start, end, value, device };
    }).sort((a, b) => a.start - b.start || a.end - b.end);
    const hours = new Map<string, Hour>();
    for (const { start, value } of withoutOverlap(list, ({ device }) => device === "watch")) addTo(hours, String(placeOf(start).hour), placeOf(start).hour, value);
    if (hours.size) result.set(day, [...hours.values()]);
  }
  return result;
}

function merged(list: Map<Origin, Averages> = new Map()) {
  const result = new Map<string, Hour[]>();
  for (const { origin, hours } of list.values()) {
    if (!origin.device) continue;
    for (const [key, hour] of hours) {
      const day = getOrAdd(result, key.slice(0, 10), (): Hour[] => []);
      const at = day.findIndex(([one]) => one === hour[0]);
      if (at < 0) day.push([...hour]);
      else day[at] = [hour[0], day[at]![1] + hour[1], day[at]![2] + hour[2], Math.min(day[at]![3], hour[3]), Math.max(day[at]![4], hour[4])];
    }
  }
  return result;
}

/** Drei Stellen genügen. Unter der letzten Stelle bliebe sonst 0 übrig, und 0 heißt „nicht gemessen“. */
const rounded = ([hour, samples, ...values]: Hour): Hour => [hour, samples, ...(values.map((value) => Math.max(Math.round(value * 1000) / 1000, 0.001)) as [number, number, number])];

/** Tag und Stunde am Ort. Beide wechseln immer zur vollen Stunde, deshalb reicht eine Rechnung je Stunde. */
function createPlaces() {
  const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const places = new Map<number, { day: string; hour: number }>();
  return (time: number) => getOrAdd(places, Math.floor(time / 3_600_000), () => {
    const [day, hour] = clock.format(time).split(" ") as [string, string];
    return { day, hour: Number(hour) };
  });
}
