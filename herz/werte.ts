import "server-only";
import { type Period, bounds } from "../diagramme/zeitraum";
import type { DayValue } from "../heute/rechnen";
import { pick } from "../heute/werte";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";

/** 31 Tage aus höchstens drei Quellen. */
const ENOUGH = 31 * 3;

export type Heart = { pulse: DayValue[]; apple: DayValue[]; garmin: DayValue[] };

/** Je Messwert eine Abfrage, denn Supabase gibt höchstens 1000 Zeilen auf einmal heraus. */
async function readMetric(metric: string, period?: Period): Promise<DayValue[]> {
  const supabase = await getAuthClient();
  const rows = supabase.from("daily_metrics").select("day, metric, source, value").eq("metric", metric).order("day", { ascending: false });
  const { data, error } = await answerInTime(Promise.resolve(
    period ? rows.gte("day", bounds(period).first).lte("day", bounds(period).last) : rows.limit(ENOUGH),
  ));
  if (error) throw new Error(`Herzwerte nicht lesbar: ${error.code}`);
  return pick(data, metric);
}

async function read(period?: Period): Promise<Heart> {
  const [pulse, apple, garmin] = await Promise.all(["resting_hr", "hrv_sdnn", "hrv_garmin"].map((metric) => readMetric(metric, period)));
  return { pulse: pulse!, apple: apple!, garmin: garmin! };
}

export const bodyMetrics = ["vo2max", "oxygen_saturation", "wrist_temperature", "body_battery_high", "stress"] as const;
export type Body = Record<(typeof bodyMetrics)[number], DayValue[]>;

/** Die übrigen Werte des Körpers. Sie stehen in `health_values`, Stunde 24 ist der ganze Tag. */
export async function getBodyIn(period: Period): Promise<Body> {
  const supabase = await getAuthClient();
  const { first, last } = bounds(period);
  const lists = await Promise.all(bodyMetrics.map(async (metric) => {
    const { data, error } = await answerInTime(Promise.resolve(
      supabase.from("health_values").select("day, metric, source, average").eq("metric", metric).eq("hour", 24).gte("day", first).lte("day", last).order("day", { ascending: false }),
    ));
    if (error) throw new Error(`Körperwerte nicht lesbar: ${error.code}`);
    return [metric, pick(data.map(({ average, ...row }) => ({ ...row, value: average })), metric)];
  }));
  return Object.fromEntries(lists);
}

/** Die neuesten Werte der angemeldeten Person. */
export const getLatestHeart = () => read();
export const getHeartIn = (period: Period) => read(period);
