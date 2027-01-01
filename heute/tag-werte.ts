import "server-only";
import { healthMetrics } from "../empfang/messwerte";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { shiftDay } from "./rechnen";
import { HISTORY, type StoredHour, onePerDay } from "./tag-rechnen";

/** Nur was die Seite zeigt. Body Battery und Stress von Garmin stehen unter „Herz und Körper“. */
const SHOWN = healthMetrics.map(({ metric }) => metric);
const COLUMNS = "metric, day, hour, source, total, minimum, average, maximum";

function check<Data>({ data, error }: { data: Data; error: { code: string } | null }) {
  if (error) throw new Error(`Messwerte nicht lesbar: ${error.code}`);
  return data;
}

/** Der erste und der letzte Tag mit Werten. `null`, wenn es noch keine gibt. */
export async function getSpan(): Promise<{ first: string; last: string } | null> {
  const supabase = await getAuthClient();
  const [first, last] = await Promise.all([true, false].map(async (ascending) =>
    check(await answerInTime(Promise.resolve(supabase.from("health_values").select("day").eq("hour", 24).in("metric", SHOWN).order("day", { ascending }).limit(1))))?.[0]?.day as string | undefined));
  return first && last ? { first, last } : null;
}

/** Der Puls je Stunde der letzten Wochen: 696 Zeilen je Quelle, Supabase gibt höchstens 1000 auf einmal heraus. */
const PULSE_PAGES = [0, 1000, 2000];

/** Die Stunden eines Tages für den Ring, dazu die Tageswerte und der Puls der Wochen davor. */
export async function getDay(day: string): Promise<{ hours: StoredHour[]; days: StoredHour[]; pulse: StoredHour[] }> {
  const supabase = await getAuthClient();
  const [hours, days, ...pulse] = await Promise.all([
    answerInTime(Promise.resolve(supabase.from("health_values").select(COLUMNS).eq("day", day).lte("hour", 23).in("metric", ["heart_rate", "active_kcal", "distance_km"]))),
    answerInTime(Promise.resolve(supabase.from("health_values").select(COLUMNS).eq("hour", 24).in("metric", SHOWN).gte("day", shiftDay(day, -HISTORY)).lte("day", day).order("day", { ascending: false }).limit(1000))),
    ...PULSE_PAGES.map((from) => answerInTime(Promise.resolve(supabase.from("health_values").select(COLUMNS).eq("metric", "heart_rate").lte("hour", 23).gte("day", shiftDay(day, -HISTORY)).lte("day", day).order("day").order("hour").order("source").range(from, from + 999)))),
  ]);
  return { hours: onePerDay(check(hours) as StoredHour[]), days: onePerDay(check(days) as StoredHour[]), pulse: onePerDay(pulse.flatMap((page) => check(page) as StoredHour[])) };
}
