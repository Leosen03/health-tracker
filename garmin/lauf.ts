import "server-only";
import { StorageError, callDatabase } from "../empfang/speichern";
import { type GarminError, type GarminExtra, type GarminMetric, fetchGarmin, fetchGarminExtras, garminDays } from "./abrufen";
import { unlockKey } from "./schloss";

type Connection = { id: string; person: string; encryptedKey: string; timeZone: string; /** Seit dem Verbinden kam noch nie alles an. */ incomplete: boolean };

/** So viele Tage holt die App nach dem Verbinden. Mehr gibt Garmin bei den Schritten nicht auf einmal her. */
export const FIRST_DAYS = 28;

/** Vergibt den Versuch, höchstens einen in 30 Minuten je Verbindung. Ohne Person für alle. */
export const takeConnections = (person?: string) => callDatabase<Connection[]>("take_garmin_connections", person ? { p_person: person } : {});

/** Falsch, wenn die Verbindung inzwischen getrennt ist. Dann wird nichts gespeichert. */
export const saveGarmin = (connection: string, metrics: GarminMetric[], error: GarminError | "KEY_UNREADABLE" | null) =>
  callDatabase<boolean>("save_garmin", { p_connection: connection, p_metrics: metrics, p_error: error });

const saveExtras = (connection: string, values: GarminExtra[]) => callDatabase<boolean>("save_garmin_values", { p_connection: connection, p_values: values });

/**
 * Holt für eine Person oder für alle die letzten sieben Tage, so füllen sich Lücken und Korrekturen kommen an.
 * Hat das erste Abrufen beim Verbinden nicht ganz geklappt, sind es noch einmal alle 28.
 * Der Ruhepuls kostet eine Abfrage je Tag: beim Öffnen der App nur heute und gestern, im täglichen Lauf alle sieben.
 */
export async function runGarmin(person?: string): Promise<{ done: number; failed: number }> {
  const connections = await takeConnections(person);
  const results = await Promise.all(connections.map((connection) => run(connection, person ? 2 : 7)));
  const done = results.filter(Boolean).length;
  return { done, failed: results.length - done };
}

/** Scheitert eine Verbindung, laufen die anderen weiter. */
async function run({ id, person, encryptedKey, timeZone, incomplete }: Connection, pulseDays: number) {
  try {
    let key: string;
    try {
      key = unlockKey(encryptedKey, person);
    } catch {
      await saveGarmin(id, [], "KEY_UNREADABLE");
      return false;
    }
    const days = garminDays(new Date(), timeZone, incomplete ? FIRST_DAYS : 7);
    const { metrics, error } = await fetchGarmin(key, days, days.toReversed().slice(0, incomplete ? FIRST_DAYS : pulseDays));
    const saved = await saveGarmin(id, metrics, error);
    if (saved && error === null) await runExtras(id, key, timeZone);
    return error === null;
  } catch (error) {
    logGarmin(error);
    return false;
  }
}

/**
 * Body Battery, Stress, Blutsauerstoff und VO₂max, immer für 28 Tage, denn das kostet nicht mehr Abfragen als einer.
 * Sie sind eine Zugabe: Scheitern sie, auch weil die Funktion in der Datenbank noch fehlt, bleibt der Abruf ein Erfolg.
 */
async function runExtras(connection: string, key: string, timeZone: string) {
  try {
    const { values, error } = await fetchGarminExtras(key, garminDays(new Date(), timeZone, FIRST_DAYS));
    if (error) console.error("Garmin, weitere Werte:", error);
    if (values.length) await saveExtras(connection, values);
  } catch (error) {
    logGarmin(error);
  }
}

/** Fremde Fehlertexte können Werte oder den Schlüssel enthalten, deshalb nur ihre Art. */
export function logGarmin(error: unknown) {
  console.error("Garmin:", error instanceof StorageError ? error.message : error instanceof Error ? error.name : "unbekannter Fehler");
}
