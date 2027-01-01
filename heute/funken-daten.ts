import "server-only";
import { localDay } from "../diagramme/zeitraum";
import type { Habit } from "../gewohnheiten/rechnen";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { FACT_DAYS, type Facts } from "./entdeckung";
import { type Days, SPAN, addSpark } from "./funken";
import { type DayValue, shiftDay } from "./rechnen";
import { type StoredValue, pick } from "./werte";

type Timed = { occurred_at: string; time_zone: string };
type Answer = PromiseLike<{ data: unknown; error: { code: string } | null }>;

/** So viele Zeilen gibt die Datenbank höchstens auf einmal zurück. */
const PAGE = 1000;
/** So viele Tage lädt eine Anfrage. Die Stücke laufen nebeneinander. */
const PIECE = 30;

function perDay(list: DayValue[]): DayValue[] {
  const days = new Map<string, number>();
  for (const { day, value } of list) days.set(day, (days.get(day) ?? 0) + value);
  return [...days].map(([day, value]) => ({ day, value }));
}

/** Alles für die Kugel der letzten Monate. Wessen Zeilen das sind, entscheidet die Datenbank anhand der Anmeldung. */
export async function getSparks(today: string, loading: Promise<Habit[] | { error: string }>): Promise<{ person: string; hasHabits: boolean; days: Days; facts: Facts }> {
  const [{ id: person }, supabase] = await Promise.all([requirePerson(), getAuthClient()]);
  const read = async <Row>(query: Answer): Promise<Row[]> => {
    const { data, error } = await answerInTime(Promise.resolve(query));
    if (error) throw new Error(`Einträge nicht lesbar: ${error.code}`);
    return data as Row[];
  };
  const first = shiftDay(today, -SPAN);
  // Die Zeitzone eines Eintrags kann den Tag verschieben, deshalb beginnt die Suche einen Tag früher. Was doppelt käme, trennt die Millisekunde.
  const pieces = Array.from({ length: SPAN / PIECE }, (_, index) => {
    const from = shiftDay(first, index * PIECE - (index ? 0 : 1));
    return [`${from}T00:00:00.000Z`, index === SPAN / PIECE - 1 ? `${shiftDay(today, 2)}T00:00:00.000Z` : `${shiftDay(first, (index + 1) * PIECE - 1)}T23:59:59.999Z`] as const;
  });
  const timed = async <Row>(table: string, columns: string) =>
    (await Promise.all(pieces.map(async ([from, to]) => {
      const rows: Row[] = [];
      for (;;) {
        const page = await read<Row>(supabase.from(table).select(columns).gte("occurred_at", from).lte("occurred_at", to).order("occurred_at").order("id").range(rows.length, rows.length + PAGE - 1));
        rows.push(...page);
        if (page.length < PAGE) return rows;
      }
    }))).flat();
  const [habits, entries, food, weights, workouts, values] = await Promise.all([
    loading,
    timed<Timed & { mood: number | null; caffeine_mg: number | null }>("entries", "occurred_at, time_zone, mood, caffeine_mg"),
    timed<Timed & { water: boolean; amount: number }>("food_log", "occurred_at, time_zone, water, amount"),
    read<{ day: string }>(supabase.from("weight_entries").select("day").gte("day", first).lte("day", today)),
    read<{ started_at: string; time_zone: string; seconds: number }>(supabase.from("workouts").select("started_at, time_zone, seconds").gte("started_at", pieces[0]![0]).order("started_at", { ascending: false }).limit(1000)),
    read<StoredValue>(supabase.from("daily_metrics").select("day, metric, source, value").in("metric", ["steps", "sleep_minutes", "resting_hr"]).gte("day", shiftDay(today, -FACT_DAYS)).order("day", { ascending: false }).limit(1000)).catch((error: unknown) => {
      // Messwerte braucht nur die Entdeckung. Kugel und Serie stehen auch ohne sie.
      explain("Messwerte für die Entdeckung", error);
      return [];
    }),
  ]);
  // Fehlen die Gewohnheiten, wäre die Kugel zu leer und die Serie zu kurz. Dann lieber gar nichts.
  if ("error" in habits) throw new Error("Gewohnheiten fehlen");

  const days: Days = new Map();
  const at = ({ occurred_at, time_zone }: Timed) => localDay(new Date(occurred_at), time_zone);
  const diary = entries.map((entry) => ({ ...entry, day: at(entry) }));
  const eaten = food.map((entry) => ({ ...entry, day: at(entry) }));
  const trainings = workouts.map(({ started_at, time_zone, seconds }) => ({ day: localDay(new Date(started_at), time_zone), seconds }));
  for (const { day } of diary) addSpark(days, day, "diary");
  for (const { day, water } of eaten) addSpark(days, day, water ? "water" : "food");
  for (const { day } of weights) addSpark(days, day, "weight");
  for (const { day } of trainings) addSpark(days, day, "move");
  for (const habit of habits) for (const day of habit.days) if (day >= first) addSpark(days, day, "habit");

  return {
    person, days, hasHabits: habits.some(({ archived }) => !archived),
    facts: {
      steps: pick(values, "steps"), sleep: pick(values, "sleep_minutes"), pulse: pick(values, "resting_hr"), trainings, habits, days,
      water: perDay(eaten.filter(({ water }) => water).map(({ day, amount }) => ({ day, value: amount }))),
      caffeine: perDay(diary.flatMap(({ day, caffeine_mg }) => (caffeine_mg ? [{ day, value: caffeine_mg }] : []))),
      mood: [...Map.groupBy(diary.filter(({ mood }) => mood !== null), ({ day }) => day)].map(([day, list]) => ({ day, value: list.reduce((total, { mood }) => total + mood!, 0) / list.length })),
    },
  };
}
