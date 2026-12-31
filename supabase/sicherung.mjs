// Sichert alle Werte verschlüsselt auf den eigenen Rechner und spielt sie zurück. Anleitung: docs/sicherung.md
// Aufruf über supabase/sicherung.ps1, damit Schlüssel und Passwort nie im Klartext auf der Platte liegen.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

/** Reihenfolge nach dem Hauptschlüssel, damit das Lesen in Teilen nichts auslässt. */
export const TABLES = [
  { name: "daily_metrics", order: "person_id,day,metric,source" },
  { name: "sleep_segments", order: "person_id,start_at,phase" },
  { name: "health_values", order: "person_id,metric,day,hour,source" },
  { name: "health_requests", order: "person_id,metric,day" },
  { name: "sync_runs", order: "id" },
  { name: "entries", order: "id" },
  { name: "entry_fields", order: "id" },
  { name: "weight_profile", order: "person_id" },
  { name: "weight_entries", order: "person_id,day" },
  { name: "settings", order: "person_id" },
  { name: "reminders", order: "person_id" },
  { name: "consents", order: "person_id,version" },
  // Haken verweisen auf Gewohnheiten und kommen beim Zurückspielen deshalb danach.
  { name: "habits", order: "id" },
  { name: "habit_checks", order: "person_id,habit_id,day" },
  { name: "foods", order: "id" },
  { name: "food_log", order: "id" },
  { name: "workouts", order: "id" },
  { name: "workout_routes", order: "workout_id" },
  { name: "workout_pulse", order: "workout_id" },
  { name: "training_plans", order: "id" },
  { name: "training_goals", order: "person_id" },
  { name: "training_exercises", order: "person_id,key" },
  { name: "nutrition_goals", order: "person_id" },
  // Zutaten und Fotos verweisen auf Rezepte.
  { name: "recipes", order: "id" },
  { name: "recipe_items", order: "recipe_id,id" },
  // Ein Foto ist groß. Die Fotos bleiben verschlüsselt, den Schlüssel hat Justin.
  { name: "recipe_photos", order: "recipe_id,person_id", page: 10 },
  { name: "shopping_items", order: "id" },
  { name: "weight_photos", order: "id", page: 10 },
  // Zuletzt, und beim Zurückspielen einzeln: Ein Name kann inzwischen jemand anderem gehören. Dann fehlt nur dieses eine Profil.
  { name: "profiles", order: "person_id", alone: true },
];
/**
 * Schlüssel erzeugt nach einem Verlust jeder neu, jedes Gerät für Mitteilungen wird neu eingeschaltet, und mit Garmin verbindet sich jeder neu.
 * Auch Freundschaften schließt und Gruppen gründet jeder neu, sonst machte das Zurückspielen ein Entfernen oder einen Austritt rückgängig. Challenges und geteilte Kopien gehören zu ihrer Gruppe.
 * Einladungscodes erstellt ebenfalls jeder neu, sonst gälte ein inzwischen benutzter oder zurückgezogener danach wieder.
 */
export const NOT_INCLUDED = ["ingest_keys", "read_keys", "push_devices", "friendships", "groups", "group_members", "challenges", "challenge_people", "shared_items", "invite_codes", "garmin_connections"];

/**
 * Nach so vielen Tagen löscht die nächste gelungene Sicherung eine alte. Gelöschte Konten sollen nach spätestens 30 Tagen auch hier weg sein,
 * und gesichert wird nur einmal pro Woche: 30 minus 7.
 */
const KEEP_DAYS = 23;

const PAGE = 1000;
// Aufbau der Datei: Kennung, Salz (16), Startwert (12), Prüfwert (16), verschlüsselter Inhalt.
const MAGIC = Buffer.from("HTSICHERUNG1");

/** @typedef {{ url: string, key: string, password: string }} Access */

/** @param {Access} access @param {string} path @param {RequestInit} [init] */
async function call({ url, key }, path, init) {
  const response = await fetch(`${url}${path}`, {
    ...init,
    headers: { apikey: key, "content-type": "application/json", ...init?.headers },
    signal: AbortSignal.timeout(30_000),
  });
  // Den Text der Antwort nicht weitergeben, er kann Werte enthalten.
  if (!response.ok) throw new Error(`Supabase antwortet auf ${path.split("?")[0]} mit ${response.status}`, { cause: response.status });
  return response;
}

/** @param {Access} access @param {string} table */
async function countRows(access, table) {
  const response = await call(access, `/rest/v1/${table}?select=*&limit=1`, { headers: { prefer: "count=exact" } });
  return totalOf(response);
}

/** Gesamtzahl aus „0-999/1201“. @param {Response} response */
function totalOf(response) {
  const total = Number(response.headers.get("content-range")?.split("/")[1]);
  if (!Number.isInteger(total)) throw new Error("Supabase nennt keine Anzahl der Zeilen");
  return total;
}

/**
 * Jeder Teil beginnt mit der letzten Zeile des vorigen. Steht dort eine andere, haben sich Zeilen
 * verschoben, und beim Weiterlesen würde unbemerkt etwas fehlen. Nicht erkennbar ist nur, wenn davor
 * gleichzeitig eine Zeile gelöscht und eine andere eingefügt wird: Die neue steht dann erst in der nächsten Sicherung.
 * @param {Access} access @param {{ name: string, order: string, page?: number }} table
 */
async function readTable(access, { name, order, page = PAGE }) {
  const keyOf = (/** @type {Record<string, unknown>} */ row) => order.split(",").map((column) => row[column]).join("|");
  /** @type {Record<string, unknown>[]} */
  const rows = [];
  for (;;) {
    const offset = Math.max(rows.length - 1, 0);
    const response = await call(access, `/rest/v1/${name}?select=*&order=${order}&limit=${page}&offset=${offset}`, { headers: { prefer: "count=exact" } });
    const total = totalOf(response);
    /** @type {Record<string, unknown>[]} */
    const part = await response.json();
    const last = rows.at(-1);
    const first = last && part.shift();
    const moved = last && (!first || keyOf(first) !== keyOf(last));
    rows.push(...part);
    if (moved || (part.length === 0 && rows.length !== total)) throw new Error(`${name} hat sich während der Sicherung geändert. Bitte noch einmal starten.`);
    if (rows.length >= total) return rows;
  }
}

/** Höchstens 1000 Konten, wir haben zwei. @param {Access} access */
async function readAccounts(access) {
  const { users } = await (await call(access, "/auth/v1/admin/users?per_page=1000")).json();
  return users.map((/** @type {{ id: string, email: string }} */ { id, email }) => ({ id, email }));
}

/** @param {string} password @param {Buffer} salt */
const deriveKey = (password, salt) => scryptSync(password.normalize("NFC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });

/** @param {object} data @param {string} password */
function encrypt(data, password) {
  const [salt, iv] = [randomBytes(16), randomBytes(12)];
  const cipher = createCipheriv("aes-256-gcm", deriveKey(password, salt), iv).setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(gzipSync(JSON.stringify(data))), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

/** @param {Buffer} bytes @param {string} password */
export function decrypt(bytes, password) {
  let position = 0;
  const take = (/** @type {number} */ length) => bytes.subarray(position, (position += length));
  if (!take(MAGIC.length).equals(MAGIC)) throw new Error("Das ist keine Sicherung des Health Trackers");
  const [salt, iv, tag] = [take(16), take(12), take(16)];
  try {
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(password, salt), iv, { authTagLength: 16 }).setAAD(MAGIC).setAuthTag(tag);
    return JSON.parse(gunzipSync(Buffer.concat([decipher.update(bytes.subarray(position)), decipher.final()])).toString());
  } catch {
    throw new Error("Falsches Passwort oder beschädigte Datei");
  }
}

/** @param {Record<string, object[]>} tables @returns {Record<string, number>} */
const countAll = (tables) => Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]));

/** @param {Access} access @param {string} folder */
export async function backUp(access, folder) {
  if (access.password.length < 16) throw new Error("Das Passwort der Sicherung braucht mindestens 16 Zeichen");
  /** @type {Record<string, object[]>} */
  const tables = {};
  for (const table of TABLES) tables[table.name] = await readTable(access, table);
  // Sonst verdrängte eine leere Sicherung nach und nach alle, in denen noch etwas steht.
  if (Object.values(tables).every((rows) => rows.length === 0)) throw new Error("In der Datenbank steht nichts. Es wurde nichts gesichert und keine alte Sicherung gelöscht.");
  // Entstand eine Gewohnheit erst, als ihre Tabelle schon gelesen war, fehlt sie hier. Ihre Haken würden das Zurückspielen abbrechen.
  const habits = new Set(tables.habits?.map((row) => /** @type {{ id: string }} */ (row).id));
  tables.habit_checks = tables.habit_checks?.filter((row) => habits.has(/** @type {{ habit_id: string }} */ (row).habit_id)) ?? [];
  // Dasselbe gilt für ein neues Rezept mit seinen Zutaten und seinem Foto.
  const recipes = new Set(tables.recipes?.map((row) => /** @type {{ id: string }} */ (row).id));
  tables.recipe_items = tables.recipe_items?.filter((row) => recipes.has(/** @type {{ recipe_id: string }} */ (row).recipe_id)) ?? [];
  tables.recipe_photos = tables.recipe_photos?.filter((row) => recipes.has(/** @type {{ recipe_id: string }} */ (row).recipe_id)) ?? [];
  // Und für ein neues Training mit seiner Strecke und seinem Puls.
  const workouts = new Set(tables.workouts?.map((row) => /** @type {{ id: string }} */ (row).id));
  tables.workout_routes = tables.workout_routes?.filter((row) => workouts.has(/** @type {{ workout_id: string }} */ (row).workout_id)) ?? [];
  tables.workout_pulse = tables.workout_pulse?.filter((row) => workouts.has(/** @type {{ workout_id: string }} */ (row).workout_id)) ?? [];
  const createdAt = new Date().toISOString();
  const bytes = encrypt({ createdAt, source: access.url, accounts: await readAccounts(access), tables }, access.password);

  const file = join(folder, `health-tracker-${createdAt.replace(/[:.]/g, "-")}.sicherung`);
  if (existsSync(file)) throw new Error("Diese Sicherung gibt es schon");
  // Erst prüfen, dann unter dem endgültigen Namen ablegen: Was so heißt, lässt sich auch lesen.
  const draft = `${file}.teil`;
  try {
    writeFileSync(draft, bytes, { flag: "wx" });
    const counts = countAll(decrypt(readFileSync(draft), access.password).tables);
    renameSync(draft, file);
    return { file, counts, removed: removeOld(folder, createdAt) };
  } catch (error) {
    rmSync(draft, { force: true });
    throw error;
  }
}

/**
 * Es zählt der Zeitpunkt im Namen, denn beim Kopieren ändert sich der der Datei. „.teil“ bleibt übrig, wenn der PC mittendrin ausgeht.
 * Alles, was anders heißt, bleibt liegen.
 * @param {string} folder @param {string} now
 */
function removeOld(folder, now) {
  const old = readdirSync(folder).filter((name) => {
    const [, day, hour, minute, second] = name.match(/^health-tracker-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-\d{3}Z\.sicherung(?:\.teil)?$/) ?? [];
    return day && Date.parse(now) - Date.parse(`${day}T${hour}:${minute}:${second}Z`) > KEEP_DAYS * 86_400_000;
  });
  for (const name of old) rmSync(join(folder, name));
  return old.length;
}

/**
 * Zu jeder alten Kennung die im Ziel. In demselben Projekt ist es dieselbe, in einem anderen das Konto mit derselben E-Mail-Adresse.
 * Wer im Ziel kein Konto hat, fehlt hier: So holt Zurückspielen niemanden zurück, der sein Konto gelöscht hat.
 * @param {Access} access @param {string} source @param {{ id: string, email: string }[]} accounts @returns {Promise<Map<string, string>>}
 */
async function matchAccounts(access, source, accounts) {
  const existing = await readAccounts(access);
  return new Map(accounts.flatMap(({ id, email }) => {
    const match = existing.find((/** @type {{ id: string, email: string }} */ account) => (source === access.url ? account.id === id : account.email === email));
    return match ? [[id, match.id]] : [];
  }));
}

/** @param {Access} access @param {string} file @param {{ addMissing?: boolean }} [options] */
export async function restore(access, file, { addMissing = false } = {}) {
  const { createdAt, source, accounts, tables } = decrypt(readFileSync(file), access.password);
  if (!addMissing) {
    for (const { name } of TABLES) if (await countRows(access, name)) throw new Error(`Das Ziel ${access.url} enthält schon Daten (${name}). Kommen sie von einem abgebrochenen Versuch, mit -Ergaenzen fortsetzen.`);
  }
  const people = await matchAccounts(access, source, accounts);
  const missing = accounts.filter((/** @type {{ id: string }} */ { id }) => !people.has(id)).map((/** @type {{ email: string }} */ { email }) => email);
  if (people.size === 0) throw new Error("Im Ziel gibt es keines der gesicherten Konten. Zuerst die Konten mit denselben E-Mail-Adressen anlegen.");
  /** @type {Record<string, number>} */
  const counts = {};
  for (const { name, page = PAGE, alone } of TABLES) {
    if (!tables[name]) continue; // Eine ältere Sicherung kennt neuere Tabellen nicht.
    /** @type {{ person_id: string }[]} */
    const saved = tables[name];
    const rows = saved.flatMap((row) => (people.has(row.person_id) ? [{ ...row, person_id: people.get(row.person_id) }] : []));
    counts[name] = rows.length;
    const step = alone ? 1 : page;
    let refused = 0;
    for (let start = 0; start < rows.length; start += step) {
      // Vorhandene Zeilen bleiben, wie sie sind.
      await call(access, `/rest/v1/${name}`, { method: "POST", headers: { prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(rows.slice(start, start + step)) }).catch((error) => {
        if (!alone || error.cause !== 409) throw error;
        refused++;
      });
    }
    if (refused) throw new Error(`${name}: ${refused} nicht zurückgespielt. Der Benutzername gehört inzwischen jemand anderem, oder das Konto fehlt im Ziel. Alles andere ist zurück${missing.length ? `, außer den Daten von Konten, die es im Ziel nicht gibt: ${missing.join(", ")}` : ""}.`);
    const total = await countRows(access, name);
    if (addMissing ? total < rows.length : total !== rows.length) throw new Error(`${name}: ${total} Zeilen im Ziel, ${rows.length} in der Sicherung`);
  }
  return { createdAt, source, missing, counts };
}

if (import.meta.main) {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, SICHERUNG_PASSWORT: password } = process.env;
  const [command, path, option] = process.argv.slice(2);
  try {
    if (!url || !key || !password || !path) throw new Error("Bitte über supabase/sicherung.ps1 starten, siehe docs/sicherung.md");
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/*$/.test(url)) throw new Error("Die Adresse muss die Form https://….supabase.co haben");
    const access = { url: url.replace(/\/+$/, ""), key, password };
    if (command === "sichern") {
      const { file, counts, removed } = await backUp(access, path);
      console.log(`Gesichert: ${file}`, counts, `Alte Sicherungen gelöscht: ${removed}`);
    } else if (command === "zurueckspielen") {
      const { createdAt, source, missing, counts } = await restore(access, path, { addMissing: option === "--ergaenzen" });
      console.log(`Zurückgespielt: Stand ${createdAt} aus ${source} nach ${access.url}`, counts);
      if (missing.length) console.log("Übersprungen, weil es im Ziel kein Konto gibt:", missing);
    } else throw new Error(`Unbekannter Befehl: ${command}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Unbekannter Fehler");
    process.exitCode = 1;
  }
}
