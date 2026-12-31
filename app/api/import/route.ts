import { localDay } from "../../../diagramme/zeitraum";
import { type DailyMetric, parseIngest, splitMetrics, splitSegments } from "../../../empfang/pruefen";
import { StorageError } from "../../../empfang/speichern";
import { parseRoute } from "../../../import/laeufe";
import { saveRoutes } from "../../../import/laeufe-speichern";
import { HEALTH_PACKET, PACKET, ROUTE_PACKET } from "../../../import/paket";
import { TIME_ZONE } from "../../../import/rechnen";
import { saveHealthDays, saveImport, saveNights } from "../../../import/speichern";
import type { HealthDay } from "../../../import/stunden";
import { parseHealthDay } from "../../../import/stunden-pruefen";
import { hasConsent } from "../../../konto/einwilligung";
import { getAuthClient } from "../../../konto/sitzung";
import { answerInTime } from "../../../konto/supabase";

/** So viele Werte erlaubt der Vertrag in einer Übertragung. */
const CONTRACT_LIMIT = 500;

/**
 * Nimmt Tageswerte, Schlafphasen, weitere Messwerte oder Läufe aus dem Import an, nur mit Anmeldung. Das Cookie schicken Browser von fremden Seiten nicht mit (SameSite).
 * `person` ist das Konto, das beim Öffnen der Seite angemeldet war. Hat es gewechselt, wird nichts gespeichert.
 */
export async function POST(request: Request) {
  try {
    const supabase = await getAuthClient();
    const claims = (await answerInTime(supabase.auth.getClaims())).data?.claims;
    if (!claims) return reply(401, { error: "Nicht angemeldet." });
    if (!hasConsent(claims.app_metadata)) return reply(403, { error: "Die Einwilligung fehlt." });
    const personId = claims.sub;

    const text = await request.text();
    if (text.length > 1_000_000) return reply(413, { error: "Das Paket ist zu groß." });
    let body: { person?: unknown; values?: unknown; segments?: unknown; health?: unknown; routes?: unknown } | null;
    try {
      body = JSON.parse(text);
    } catch {
      return reply(400, { error: "Das ist kein gültiges JSON." });
    }
    if (body?.person !== personId) return reply(409, { error: "Ein anderes Konto ist angemeldet." });

    const { values, segments, health, routes } = body;
    if (routes !== undefined) {
      if (!Array.isArray(routes) || !routes.length || routes.length > ROUTE_PACKET) return reply(422, { error: "Falsche Form." });
      const now = new Date();
      const accepted = routes.map((route) => parseRoute(route, now)).filter((route) => route !== null);
      const known = accepted.length ? await saveRoutes(supabase, personId, accepted) : 0;
      return reply(200, { saved: accepted.length, refused: routes.length - accepted.length, known });
    }
    if (health !== undefined) {
      if (!Array.isArray(health) || !health.length || health.length > HEALTH_PACKET) return reply(422, { error: "Falsche Form." });
      const today = localDay(new Date(), TIME_ZONE);
      // Kommt ein Tag doppelt vor, gilt der erste. Sonst mischten sich seine Stunden.
      const accepted = new Map<string, HealthDay>();
      let [rows, refused] = [0, 0];
      for (const item of health) {
        const parsed = parseHealthDay(item, today);
        const key = parsed && `${parsed.metric} ${parsed.day}`;
        if (!key || accepted.has(key)) {
          refused += Array.isArray(item?.hours) ? item.hours.length : 1;
          continue;
        }
        accepted.set(key, parsed);
        rows += parsed.hours.length;
      }
      if (rows > HEALTH_PACKET) return reply(422, { error: "Falsche Form." });
      const present = accepted.size ? await saveHealthDays(personId, [...accepted.values()]) : 0;
      return reply(200, { saved: rows, refused, present });
    }
    if (segments !== undefined) {
      const parsed = parseIngest({ schemaVersion: 1, source: "apple", timeZone: TIME_ZONE, dailyMetrics: [], sleepSegments: segments });
      if ("error" in parsed || !parsed.data.sleepSegments!.length) return reply(422, { error: "Falsche Form." });
      const { accepted, rejected } = splitSegments(parsed.data, new Date());
      const kept = accepted.length ? await saveNights(personId, accepted) : 0;
      return reply(200, { saved: accepted.length, refused: rejected.length, kept });
    }
    if (!Array.isArray(values) || !values.length || values.length > PACKET) return reply(422, { error: "Falsche Form." });
    const accepted: DailyMetric[] = [];
    for (let start = 0; start < values.length; start += CONTRACT_LIMIT) {
      const parsed = parseIngest({ schemaVersion: 1, source: "apple", timeZone: TIME_ZONE, dailyMetrics: values.slice(start, start + CONTRACT_LIMIT) });
      if ("error" in parsed) return reply(422, { error: "Falsche Form." });
      accepted.push(...splitMetrics(parsed.data, new Date()).accepted);
    }
    // Kommt ein Tag doppelt vor, gilt der letzte Eintrag. Zweimal in einem Paket lehnt die Datenbank ab.
    const unique = [...new Map(accepted.map((value) => [`${value.day} ${value.metric}`, value])).values()];
    if (unique.length) await saveImport(personId, unique);
    return reply(200, { saved: unique.length, refused: values.length - accepted.length });
  } catch (error) {
    // Fremde Fehlertexte können Werte enthalten, deshalb nur ihre Art.
    console.error("Import:", error instanceof StorageError ? error.message : error instanceof Error ? error.name : "unbekannter Fehler");
    return reply(500, { error: "Serverfehler." });
  }
}

const reply = (status: number, body: object) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
