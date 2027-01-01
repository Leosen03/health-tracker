// Probe für die Aufgaben 1.11 und 2.8: Was liefert die Garmin-Uhr? Aufruf: node garmin/probe.mjs
// Fragt den Schlüssel verdeckt ab und speichert nichts. Zeigt nur Feldnamen, ihre Form und an wie vielen Tagen sie da sind, nie einen Wert.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

const SERVER = "https://personal.connectapi.garmin.com";
const DAYS = 28;

const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const daysAgo = (count) => new Date(Date.parse(today) - count * 86_400_000).toISOString().slice(0, 10);
const from = daysAgo(DAYS - 1);

const stop = (text) => {
  console.log(text);
  process.exit(1);
};

async function askHidden(question) {
  // Manche Fenster von Git Bash geben Node keine echte Konsole. Dort stünde der Schlüssel sichtbar da.
  if (!process.stdin.isTTY) stop("Hier lässt sich nichts verdeckt eingeben. Bitte in PowerShell starten.");
  process.stdout.write(question);
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const input = createInterface({ input: process.stdin, output: silent, terminal: true, historySize: 0 });
  input.on("SIGINT", () => stop("\nAbgebrochen."));
  const answer = await input.question("");
  input.close();
  console.log();
  return answer.trim();
}

/** Antwort als { status, body }. Der Text eines Fehlers bleibt weg, er könnte Persönliches enthalten. */
async function call(path, authorization, method = "GET") {
  try {
    const response = await fetch(SERVER + path, { method, headers: { authorization }, signal: AbortSignal.timeout(20_000) });
    const text = await response.text();
    if (!response.ok || !text) return { status: response.status };
    try {
      return { status: response.status, body: JSON.parse(text) };
    } catch {
      return { status: response.status, body: text };
    }
  } catch {
    return { status: "keine Antwort" };
  }
}

/** Beschreibt nur die Form eines Werts. */
function shape(value) {
  if (Array.isArray(value)) return "Liste";
  if (value === null) return "leer";
  if (typeof value === "object") return `Objekt mit ${Object.keys(value).join(", ")}`;
  if (typeof value === "number") return Number.isInteger(value) ? "ganze Zahl" : "Kommazahl";
  if (typeof value !== "string") return "Ja/Nein";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Text JJJJ-MM-TT";
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? "Text mit Datum und Uhrzeit" : "Text";
}

const isThere = (value) => value !== undefined && value !== null && value !== 0;

/** Zu jedem Feld: vorhanden oder fehlt, an wie vielen Tagen und in welcher Form. */
function showFields(rows, fields) {
  for (const field of fields) {
    const found = rows.map((row) => row?.[field]).filter(isThere);
    const forms = [...new Set(found.map(shape))].join(" / ");
    console.log(`  ${field}: ${found.length ? `vorhanden an ${found.length} von ${rows.length} Tagen (${forms})` : "fehlt"}`);
  }
  const others = [...new Set(rows.flatMap((row) => Object.keys(row ?? {})))].filter((name) => !fields.includes(name));
  console.log(`  Weitere Felder: ${others.join(", ") || "keine"}`);
}

function report(title, { status, body }, rows, fields) {
  console.log(`\n${title}: Antwort ${status}`);
  if (Array.isArray(rows) && rows.length) showFields(rows, fields);
  else if (body === undefined) console.log("  Keine Daten.");
  else console.log(`  Keine Tage. Form der Antwort: ${shape(body)}`);
}

/** Zählt, wozu die Schlafzeit passt. Eine Minute Abweichung gilt als gleich. */
function compareSleep(nights) {
  const seconds = (night, ...fields) => fields.reduce((sum, field) => sum + (night[field] ?? 0), 0);
  const near = (a, b) => Math.abs(a - b) <= 60;
  const phases = ["deepSleepSeconds", "lightSleepSeconds", "remSleepSeconds"];
  const counts = {};
  for (const night of nights.filter((each) => isThere(each.sleepTimeSeconds))) {
    const total = night.sleepTimeSeconds;
    const matches = [
      near(total, seconds(night, ...phases)) && "tief + leicht + REM",
      isThere(night.awakeSleepSeconds) && near(total, seconds(night, ...phases, "awakeSleepSeconds")) && "tief + leicht + REM + wach",
      isThere(night.unmeasurableSleepSeconds) && near(total, seconds(night, ...phases, "unmeasurableSleepSeconds")) && "tief + leicht + REM + nicht messbar",
    ].filter(Boolean).join(" und ") || "nichts davon";
    counts[matches] = (counts[matches] ?? 0) + 1;
  }
  console.log("  sleepTimeSeconds passt zu:");
  for (const [name, count] of Object.entries(counts)) console.log(`    ${name}: ${count}-mal`);

  // „Local“ steht schon in Ortszeit. Ein Text beginnt dann mit dem Tag, eine Zahl zählt Millisekunden.
  const dayOf = (time) => (typeof time === "number" ? new Date(time).toISOString() : String(time)).slice(0, 10);
  const ended = nights.filter((night) => isThere(night.sleepEndTimestampLocal));
  const same = ended.filter((night) => dayOf(night.sleepEndTimestampLocal) === night.calendarDate);
  console.log(`  calendarDate ist der Tag des Aufwachens: ${same.length} von ${ended.length} Nächten`);
}

console.log("Der Schlüssel erscheint beim Einfügen nicht. Einfügen mit Strg+V oder Rechtsklick, dann Enter.");
const key = await askHidden("Garmin-Schlüssel: ");
if (!/^[\x21-\x7e]+$/.test(key)) stop("Das ist kein Schlüssel: leer, mit Leerzeichen oder mit Sonderzeichen. Bitte noch einmal starten.");

const login = await call("/personalapitoken-service/personal-api/personal-api-key/token", `ApiKey ${key}`, "POST");
console.log(`Zugriffstoken: Antwort ${login.status}`);
if (login.body === undefined) {
  stop({ 401: "Garmin kennt den Schlüssel nicht, oder er ist abgelaufen.", 429: "Zu viele Anfragen. Bitte später noch einmal." }[login.status] ?? "Kein Token erhalten.");
}
console.log(`  Form: ${shape(login.body)}`);
const fields = typeof login.body === "object" ? login.body : {};
for (const [name, value] of Object.entries(fields)) console.log(`  ${name}: ${shape(value)}`);
const token = typeof login.body === "string" ? login.body.trim() : (fields.access_token ?? fields.accessToken ?? fields.token);
if (typeof token !== "string") stop("In der Antwort ist kein bekanntes Feld für das Token. Die Feldnamen oben helfen weiter.");
const bearer = `Bearer ${token}`;

console.log(`\nZeitraum: die letzten ${DAYS} Tage. „Fehlt“ heißt: an keinem Tag, oder überall 0.`);

const sleep = await call(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${from}&endDate=${today}`, bearer);
report("Schlaf", sleep, sleep.body, ["calendarDate", "sleepTimeSeconds", "deepSleepSeconds", "lightSleepSeconds", "remSleepSeconds", "awakeSleepSeconds", "unmeasurableSleepSeconds", "sleepEndTimestampLocal"]);
if (Array.isArray(sleep.body) && sleep.body.length) compareSleep(sleep.body);

const hrv = await call(`/hrv-service/hrv/daily/${from}/${today}`, bearer);
report("HRV", hrv, hrv.body?.hrvSummaries, ["calendarDate", "lastNightAvg"]);

const steps = await call(`/usersummary-service/stats/steps/daily/${from}/${today}`, bearer);
report("Schritte", steps, steps.body, ["calendarDate", "totalSteps"]);

// Ein Tag je Abfrage, deshalb nur eine Woche.
const pulse = [];
for (let count = 6; count >= 0; count--) pulse.push(await call(`/wellness-service/wellness/dailyHeartRate?date=${daysAgo(count)}`, bearer));
const statuses = [...new Set(pulse.map(({ status }) => status))].join(", ");
report("Ruhepuls, letzte 7 Tage", { status: statuses, body: pulse.find(({ body }) => body)?.body }, pulse.flatMap(({ body }) => body ?? []), ["calendarDate", "restingHeartRate"]);

// Aufgabe 2.8: weitere Werte, jeweils nur für abgeschlossene Tage.
const yesterday = daysAgo(1);
const summaries = await call(`/usersummary-service/v2/dailysummaries?startDate=${from}&endDate=${yesterday}`, bearer);
const summaryRows = Array.isArray(summaries.body?.data) ? summaries.body.data : undefined;
report("Tagesübersicht", summaries, summaryRows, ["calendarDate", "source", "bodyBattery", "stress", "pulseOx"]);
for (const [title, group, names] of [["Body Battery", "bodyBattery", ["maxValue"]], ["Stress", "stress", ["avgLevel"]], ["Blutsauerstoff", "pulseOx", ["avgValue"]]]) {
  report(title, summaries, summaryRows?.map((row) => row?.[group] ?? {}), names);
}
const vo2max = await call(`/metrics-service/metrics/maxmet/daily/${from}/${yesterday}`, bearer);
report("VO₂max", vo2max, Array.isArray(vo2max.body) ? vo2max.body.map((row) => row?.generic ?? {}) : undefined, ["calendarDate", "vo2MaxPreciseValue", "vo2MaxValue"]);

console.log("\nFertig. Gespeichert wurde nichts.");
