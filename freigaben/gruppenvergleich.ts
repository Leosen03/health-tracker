import { type Format, formatValue } from "../diagramme/werte";
import { dateOf } from "../heute/texte";
import type { GroupMetric } from "./messwerte";

/** Ab so vielen Tagen gibt die Datenbank einen Schnitt heraus. Aus weniger ließen sich einzelne Tage zurückrechnen. */
const ENOUGH = 7;

type Average = { days: number; average: number | null };
/** Was `compare_group()` je Mitglied liefert: nur die Messwerte der Gruppe. */
export type MemberValues = { id: string; weight?: { value: number; day: string } | null; gym?: { week: number; average: number } | null } & Partial<Record<Exclude<GroupMetric, "weight" | "gym">, Average>>;
export type ComparedRow = { id: string; name: string; me: boolean; value: string; detail?: string };

// Bei Schritten sagt die Überschrift schon, was gezählt wird.
const formats: Record<Exclude<GroupMetric, "weight" | "gym">, Format> = { steps: { unit: "" }, sleep_minutes: "duration", resting_hr: { unit: "Schläge/min" }, hrv_sdnn: { unit: "ms" }, hrv_garmin: { unit: "ms" } };
const days = (count: number) => (count === 1 ? "1 Tag" : `${count} Tage`);
const NOTHING = { value: "keine Angabe" };

/** Wie der Wert dasteht und wie er sortiert wird. Ohne `rank` steht jemand unten. */
function show(metric: GroupMetric, values: MemberValues, today: string): { value: string; detail?: string; rank?: number[] } {
  if (metric === "weight") return values.weight ? { value: formatValue(values.weight.value, { unit: "kg", digits: 1 }), detail: `am ${dateOf(values.weight.day, today)}` } : NOTHING;
  if (metric === "gym") {
    const { gym } = values;
    return gym ? { value: days(gym.week), detail: `diese Woche, sonst ${gym.average.toLocaleString("de-DE")} je Woche`, rank: [gym.week, gym.average] } : NOTHING;
  }
  const found = values[metric];
  if (!found || found.days === 0) return NOTHING;
  if (found.average === null) return { value: "Noch kein Schnitt", detail: `${days(found.days)} mit Wert, nötig sind ${ENOUGH}` };
  return { value: formatValue(found.average, formats[metric]).trim(), detail: `Schnitt aus ${found.days} Tagen`, rank: [found.average] };
}

/** Bei Schritten und Gym steht der höchste Wert oben. Alle anderen Messwerte haben keine Rangliste, dort steht man selbst zuerst. */
export const isRanked = (metric: GroupMetric) => metric === "steps" || metric === "gym";

export function cardsOf(metrics: GroupMetric[], members: { id: string; username: string }[], values: MemberValues[], me: string, today: string): { metric: GroupMetric; rows: ComparedRow[] }[] {
  const byId = new Map(values.map((one) => [one.id, one]));
  const present = [...members].sort((a, b) => Number(b.id === me) - Number(a.id === me)).filter(({ id }) => byId.has(id));
  return metrics.map((metric) => {
    const rows = present.map(({ id, username }) => ({ id, name: id === me ? "Du" : username, me: id === me, ...show(metric, byId.get(id)!, today) }));
    if (isRanked(metric)) rows.sort((a, b) => (b.rank?.[0] ?? -1) - (a.rank?.[0] ?? -1) || (b.rank?.[1] ?? 0) - (a.rank?.[1] ?? 0));
    return { metric, rows: rows.map(({ id, name, me, value, detail }) => ({ id, name, me, value, detail })) };
  });
}
