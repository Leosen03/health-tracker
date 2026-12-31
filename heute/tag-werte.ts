import "server-only";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { shiftDay } from "./rechnen";
import { HISTORY, type StoredHour, onePerDay } from "./tag-rechnen";

const COLUMNS = "metric, day, hour, source, total, minimum, average, maximum";

function check<Data>({ data, error }: { data: Data; error: { code: string } | null }) {
  if (error) throw new Error(`Messwerte nicht lesbar: ${error.code}`);
  return data;
}

/** Der erste und der letzte Tag mit Werten. `null`, wenn es noch keine gibt. */
export async function getSpan(): Promise<{ first: string; last: string } | null> {
  const supabase = await getAuthClient();
  const [first, last] = await Promise.all([true, false].map(async (ascending) =>
    check(await answerInTime(Promise.resolve(supabase.from("health_values").select("day").eq("hour", 24).order("day", { ascending }).limit(1))))?.[0]?.day as string | undefined));
  return first && last ? { first, last } : null;
}

/** Die Stunden eines Tages für den Ring und die Tageswerte der Wochen davor. */
export async function getDay(day: string): Promise<{ hours: StoredHour[]; days: StoredHour[] }> {
  const supabase = await getAuthClient();
  const [hours, days] = await Promise.all([
    answerInTime(Promise.resolve(supabase.from("health_values").select(COLUMNS).eq("day", day).lte("hour", 23).in("metric", ["heart_rate", "active_kcal", "distance_km"]))),
    answerInTime(Promise.resolve(supabase.from("health_values").select(COLUMNS).eq("hour", 24).gte("day", shiftDay(day, -HISTORY)).lte("day", day).order("day", { ascending: false }).limit(1000))),
  ]);
  return { hours: onePerDay(check(hours) as StoredHour[]), days: onePerDay(check(days) as StoredHour[]) };
}
