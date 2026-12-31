import "server-only";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { garminReady } from "./schloss";

export type GarminConnection = { /** Gibt es noch keinen Erfolg, fehlt die Zeit. */ fetched?: string; /** key: Garmin lehnt den Schlüssel ab. unreadable: Der Server kann ihn nicht mehr öffnen. wait: vergeht von selbst. */ problem?: "key" | "unreadable" | "wait"; /** Der letzte Versuch ist mindestens 30 Minuten her. */ due: boolean; tried: string };

const time = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Berlin" });
const problems: Record<string, GarminConnection["problem"]> = { KEY_REJECTED: "key", KEY_UNREADABLE: "unreadable" };
const PAUSE = 30 * 60_000;

/** Die eigene Verbindung. `null`: nicht verbunden. `undefined`: Der Server ist für Garmin noch nicht eingerichtet. */
export async function getGarmin(): Promise<GarminConnection | null | undefined> {
  if (!garminReady()) return undefined;
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("garmin_connections").select("last_try_at, last_success_at, error")));
  if (error) throw new Error(`Garmin nicht lesbar: ${error.code}`);
  const row = data![0] as { last_try_at: string | null; last_success_at: string | null; error: string | null } | undefined;
  if (!row) return null;
  return {
    ...(row.last_success_at && { fetched: `${time.format(new Date(row.last_success_at))} Uhr` }),
    ...(row.error && { problem: problems[row.error] ?? "wait" }),
    due: !row.last_try_at || Date.now() - Date.parse(row.last_try_at) >= PAUSE,
    tried: row.last_try_at ?? "",
  };
}
