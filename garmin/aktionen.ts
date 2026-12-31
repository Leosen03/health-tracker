"use server";

import { refresh } from "next/cache";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { type GarminError, fetchGarmin, garminDays } from "./abrufen";
import { FIRST_DAYS, saveGarmin, takeConnections } from "./lauf";
import { garminReady, lockKey } from "./schloss";

/** `incomplete`: verbunden, aber nicht alles kam an. Den Rest holt der nächste Abruf. */
type Result = Promise<{ error: string } | { incomplete: boolean }>;

const problems: Record<GarminError, string> = {
  KEY_REJECTED: "Garmin nimmt diesen Schlüssel nicht an. Kopiere ihn noch einmal ganz, oder erstelle bei Garmin einen neuen.",
  RATE_LIMITED: "Garmin lässt gerade keine weiteren Abfragen zu. Versuch es in einer halben Stunde noch einmal.",
  UNAVAILABLE: "Garmin antwortet gerade nicht. Versuch es später noch einmal.",
};

/** Probiert den Schlüssel aus und speichert ihn erst, wenn Garmin antwortet. Bis dahin bleibt eine bisherige Verbindung bestehen. */
export async function connectGarmin({ key, timeZone }: { key: string; timeZone: string }): Result {
  let incomplete = false;
  try {
    const { id: person } = await requirePerson();
    if (!garminReady()) throw new Error("GARMIN_SCHLUESSEL fehlt");
    const trimmed = typeof key === "string" ? key.trim() : "";
    if (!/^[\x21-\x7e]{8,2000}$/.test(trimmed)) return { error: "Das sieht nicht wie ein ganzer Schlüssel aus. Kopiere ihn noch einmal bei Garmin." };
    if (typeof timeZone !== "string" || timeZone.length === 0 || timeZone.length > 64) throw new Error("Ungültige Zeitzone");
    const days = garminDays(new Date(), timeZone, FIRST_DAYS); // Wirft bei einer unbekannten Zeitzone.

    const { metrics, error } = await fetchGarmin(trimmed, days, days.toReversed());
    if (error && metrics.length === 0) return { error: problems[error] };
    incomplete = error !== null;

    const supabase = await getAuthClient();
    const connected = await answerInTime(Promise.resolve(supabase.rpc("connect_garmin", { p_encrypted_key: lockKey(trimmed, person), p_time_zone: timeZone })));
    if (connected.error) return explain("Garmin", connected.error);
    // Vermerkt den Versuch, sonst holt „Heute“ gleich noch einmal.
    await takeConnections(person);
    const own = await answerInTime(Promise.resolve(supabase.from("garmin_connections").select("id")));
    if (own.error) return explain("Garmin", own.error);
    if (own.data![0]) await saveGarmin(own.data![0].id as string, metrics, error);
  } catch (error) {
    return explain("Garmin", error);
  }
  refresh();
  return { incomplete };
}

/** Löscht den Schlüssel aus der App. Die Werte bleiben, ein laufender Abruf speichert nichts mehr. */
export async function disconnectGarmin(): Result {
  try {
    const { id } = await requirePerson();
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("garmin_connections").delete().eq("person_id", id).select("id")));
    if (error) return explain("Garmin", error);
  } catch (error) {
    return explain("Garmin", error);
  }
  refresh();
  return { incomplete: false };
}
