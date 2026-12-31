import "server-only";
import { shiftDay } from "../heute/rechnen";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import type { Entry, Field } from "./eintrag";
import { pageOf } from "./tag";

const COLUMNS = "id, occurred_at, time_zone, mood, energy, stress, caffeine_mg, drink, alcohol_drinks, breathing_minutes, meditation_minutes, note, custom";

/** Eigene Felder, auch entfernte. Welche Zeilen das sind, entscheidet überall hier die Datenbank anhand der Anmeldung. */
export async function getFields(): Promise<Field[]> {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("entry_fields").select("id, name, type, archived_at").order("created_at")));
  if (error) throw new Error(`Felder nicht lesbar: ${error.code}`);
  return data.map(({ id, name, type, archived_at }) => ({ id, name, type, archived: archived_at !== null }));
}

/** So viele Zeilen liest eine Seite höchstens, und so viele Tage zeigt sie. Dazu gehört der heutige. */
const [ROWS, DAYS] = [300, 15];

/** Die letzten Tage mit Einträgen, auf Wunsch erst die vor `before`. */
export async function getDays(before?: string) {
  const supabase = await getAuthClient();
  const query = supabase.from("entries").select(COLUMNS).order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(ROWS);
  // Am spätesten Ort der Welt endet der Tag davor um 12 Uhr UTC. Den Rest sortiert tag.ts aus.
  const { data, error } = await answerInTime(Promise.resolve(before ? query.lte("occurred_at", `${before}T12:00:00Z`) : query));
  if (error) throw new Error(`Einträge nicht lesbar: ${error.code}`);
  return pageOf(data as Entry[], { count: DAYS, cut: data.length === ROWS, before });
}

/** Alle Zeilen eines Tages. Weil jede ihre eigene Zeitzone hat, reicht die Suche weiter, von UTC+14 bis UTC−12. Den Rest sortiert tag.ts aus. */
export async function getDay(day: string): Promise<Entry[]> {
  const supabase = await getAuthClient();
  const query = supabase.from("entries").select(COLUMNS).gte("occurred_at", `${shiftDay(day, -1)}T10:00:00Z`).lte("occurred_at", `${shiftDay(day, 1)}T12:00:00Z`).order("occurred_at");
  const { data, error } = await answerInTime(Promise.resolve(query));
  if (error) throw new Error(`Tag nicht lesbar: ${error.code}`);
  return data;
}

export async function getEntry(id: string): Promise<Entry | undefined> {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("entries").select(COLUMNS).eq("id", id)));
  if (error) throw new Error(`Eintrag nicht lesbar: ${error.code}`);
  return data[0];
}
