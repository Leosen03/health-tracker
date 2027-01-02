// Nachbau von Supabase für die Browsertests, nur im Arbeitsspeicher: Anmeldung und Datenbank mit den echten Zugriffsregeln.
// Konten entstehen beim ersten Anmelden, das Passwort ist für alle gleich.
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";
import { CONSENT_VERSION } from "../../konto/einwilligung.ts";
import { allowInvites, createDatabase, restAs, supabaseFetch } from "./supabase.ts";

const PORT = Number(process.argv[2]);
const PASSWORD = "richtiges-passwort";

const database = await createDatabase();
// Jeder Test legt eigene Konten an, zusammen weit mehr als 20. Die Grenze selbst prüft einladungscodes.test.ts.
await database.exec("do $$ begin execute replace(pg_get_functiondef('public.redeem_invite_code(text)'::regprocedure), '>= 20 ', '>= 100000 '); end $$");
const asServer = supabaseFetch(database, "sb_secret_test");

const users = new Map(); // E-Mail -> { id, email, consent }
const deleted = new Set(); // E-Mail von gelöschten Konten. Sie entstehen beim Anmelden nicht von selbst neu, nur über die Registrierung.
async function addUser(user) {
  await database.query("insert into auth.users (id, email) values ($1, $2)", [user.id, user.email]);
  if (user.email.startsWith("einladend-")) await allowInvites(database, [user.id]); // sonst trägt das jemand von Hand ein
  users.set(user.email, user);
  deleted.delete(user.email);
}
/** Ein Token gilt weiter, auch wenn es das Konto nicht mehr gibt. Nur die Anmeldung selbst weiß davon. */
const exists = (user) => users.get(user.email) === user;
const tokens = new Map(); // Zugriffstoken -> { user, id }
const refreshTokens = new Map(); // Erneuerungstoken -> { user, id }, id ist die Sitzung eines Geräts

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
// „signiert-…“ bekommt Tokens mit echter Unterschrift. Die App prüft sie selbst, ohne hier nachzufragen, und merkt deshalb nicht, dass es das Konto nicht mehr gibt.
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const KEY_ID = "test-schluessel";

function createSession(user, id = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  // „kurz-…“ bekommt fast abgelaufene Tokens, damit die App sie bei jedem Aufruf erneuern muss.
  const lifetime = user.email.includes("kurz-") ? 5 : 3600;
  const claims = { sub: user.id, email: user.email, role: "authenticated", aal: "aal1", app_metadata: metadata(user), iat: now, exp: now + lifetime, jti: randomUUID() };
  const signed = user.email.startsWith("signiert-");
  const content = `${encode(signed ? { alg: "ES256", typ: "JWT", kid: KEY_ID } : { alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  const access_token = `${content}.${signed ? sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url") : encode("test")}`;
  const refresh_token = randomUUID();
  tokens.set(access_token, { user, id });
  refreshTokens.set(refresh_token, { user, id });
  return { access_token, refresh_token, token_type: "bearer", expires_in: lifetime, expires_at: now + lifetime, user: describe(user) };
}

// Nachbau von Open Food Facts mit erfundenen Produkten. Unbekannte Nummern ergeben 404 wie beim Original.
const nutrition = (per, nutrients) => ({ aggregated_set: { preparation: "as_sold", per, nutrients } });
const foods = {
  "2001234567893": [200, { status: "success", product: { product_name: "Haferkekse", brands: "Musterbäckerei", nutrition: nutrition("100g", {
    "energy-kcal": { value: 452, unit: "kcal" }, fat: { value: 18.5, unit: "g" }, "saturated-fat": { value: 7.2, unit: "g" }, carbohydrates: { value: 62, unit: "g" },
    sugars: { value: 21.4, unit: "g" }, fiber: { value: 5.1, unit: "g" }, proteins: { value: 7.9, unit: "g" }, salt: { value: 0.62, unit: "g" },
  }) } }],
  // Lücken und Unmögliches: Fett und Ballaststoffe fehlen, Zucker liegt über den Kohlenhydraten.
  "2009876543213": [200, { status: "success", product: { product_name: "Apfelschorle", nutrition: nutrition("100ml", { "energy-kj": { value: 100 }, carbohydrates: { value: 5 }, sugars: { value: 6 } }) } }],
  // Mit Packungsangaben: eine Dose und Scheiben zu je 20 g.
  "2002220001117": [200, { status: "success", product: { product_name: "Wildfang Energy Drink", brands: "Wildfang", quantity: "500 ml", product_quantity: 500, serving_quantity: 500, nutrition: nutrition("100ml", { "energy-kcal": { value: 46 }, carbohydrates: { value: 11 }, sugars: { value: 11 } }) } }],
  "2002220002220": [200, { status: "success", product: { product_name: "Gouda in Scheiben", brands: "Musterhof", quantity: "500g, 25x20g", product_quantity: 500, nutrition: nutrition("100g", { "energy-kcal": { value: 360 }, fat: { value: 29 }, carbohydrates: { value: 0 }, proteins: { value: 24 } }) } }],
  "2002220003333": [200, { status: "success", product: { product_name: "Chicken Nuggets", brands: "Musterhof", quantity: "500 g", product_quantity: 500, serving_quantity: 125, nutrition: nutrition("100g", { "energy-kcal": { value: 234 }, fat: { value: 12 }, carbohydrates: { value: 17 }, proteins: { value: 14 } }) } }],
  "2005550002229": [500, { status: "failure" }],
  "2005550003332": [429, {}],
  "2005550004445": [200, { status: "success", product: { product_name: "<img src=x onerror=alert(1)>Kekse", brands: "<b>Marke</b>", nutrition: nutrition("100g", {}) } }],
};

/** Treffer der Suche nach Namen: nur „Haferkekse“ mit Werten, „Weltkekse“ gibt es erst ohne die Grenze auf Deutschland. */
function searchFoods(query) {
  const hit = (code, product_name, brands, nutriments = {}) => ({ code, product_name, brands, nutriments });
  if (query.includes("Störung")) return [500, {}];
  if (query.includes("Weltkekse")) return [200, { hits: query.includes("germany") ? [] : [hit("2001234567893", "Weltkekse", ["xx:fernweh"], { "energy-kcal_100g": 452 })] }];
  if (query.includes("Haverkeks~2")) return [200, { hits: [hit("2001234567893", "Haferkekse", ["xx:musterbäckerei"], { "energy-kcal_100g": 450 })] }];
  if (/wildfang/i.test(query)) return [200, { hits: [{ ...hit("2002220001117", "Wildfang Energy Drink", ["xx:wildfang"], { "energy-kcal_100g": 46, proteins_100g: 0, fat_100g: 0, carbohydrates_100g: 11 }), quantity: "500 ml", product_quantity: 500, serving_quantity: 500 }] }];
  if (/gouda/i.test(query)) return [200, { hits: [{ ...hit("2002220002220", "Gouda in Scheiben", ["xx:musterhof"], { "energy-kcal_100g": 360, proteins_100g: 24, fat_100g: 29, carbohydrates_100g: 0 }), quantity: "500g, 25x20g", product_quantity: 500 }] }];
  if (/nuggets/i.test(query)) return [200, { hits: [{ ...hit("2002220003333", "Chicken Nuggets", ["xx:musterhof"], { "energy-kcal_100g": 234, proteins_100g: 14, fat_100g: 12, carbohydrates_100g: 17 }), quantity: "500 g", product_quantity: 500, serving_quantity: 125 }] }];
  if (!/kekse/i.test(query)) return [200, { hits: [] }];
  return [200, { hits: [
    hit("2005550004445", "<img src=x onerror=alert(1)>Kekse", ["<b>Marke</b>"]),
    hit("2001234567893", "Haferkekse", ["xx:musterbäckerei"], { "energy-kcal_100g": 450, proteins_100g: 8, fat_100g: 18, carbohydrates_100g: 62 }),
  ] }];
}

const metadata = ({ consent }) => (consent ? { consent } : {});
const describe = ({ id, email, consent }) => ({ id, email, aud: "authenticated", role: "authenticated", app_metadata: metadata({ consent }), user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });

const server = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
  const url = new URL(request.url, "http://localhost");
  const route = `${request.method} ${url.pathname.replace("/auth/v1", "")}`;
  const send = (status, data) => response.writeHead(status, { "content-type": "application/json" }).end(data === undefined ? undefined : JSON.stringify(data));
  const fail = (status, code) => send(status, { code, error_code: code, msg: code });

  if (route === "GET /bereit") return send(200, {});
  if (route === "GET /.well-known/jwks.json") return send(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "ES256", use: "sig", key_ops: ["verify"] }] });
  if (request.method === "GET" && url.pathname.startsWith("/api/v3.6/product/")) {
    const code = url.pathname.split("/").at(-1);
    const [status, data] = Object.hasOwn(foods, code) ? foods[code] : [404, { status: "failure", result: { id: "product_not_found" } }];
    return send(status, data);
  }
  if (route === "GET /search") return send(...searchFoods(url.searchParams.get("q")));
  // Nachbau von Garmin mit erfundenen Werten für jeden gefragten Tag. Gültig ist jeder Schlüssel, der mit „gueltig-“ beginnt.
  if (route === "POST /personalapitoken-service/personal-api/personal-api-key/token") {
    const key = request.headers.authorization?.replace("ApiKey ", "") ?? "";
    return key.startsWith("gueltig-") ? response.writeHead(200, { "content-type": "text/plain" }).end(key) : send(401, {});
  }
  if (request.headers.authorization?.startsWith("Bearer gueltig-")) {
    const days = (from, to) => Array.from({ length: (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 }, (_, index) => new Date(Date.parse(from) + index * 86_400_000).toISOString().slice(0, 10));
    const [service, last] = [url.pathname.split("/")[1], url.pathname.split("/").slice(-2)];
    if (service === "sleep-service") return send(200, days(url.searchParams.get("startDate"), url.searchParams.get("endDate")).map((calendarDate) => ({ calendarDate, sleepTimeSeconds: 27_000 })));
    if (service === "hrv-service") return send(200, { hrvSummaries: days(...last).map((calendarDate) => ({ calendarDate, lastNightAvg: 58 })) });
    // Am zweiten Tag fehlen Blutsauerstoff und VO₂max, Body Battery und Stress sind da.
    if (url.pathname.endsWith("/dailysummaries")) {
      const summary = { source: "garmin", bodyBattery: { minValue: 15, maxValue: 85 }, stress: { avgLevel: 27 }, pulseOx: { avgValue: 96 } };
      return send(200, { data: days(url.searchParams.get("startDate"), url.searchParams.get("endDate")).map((calendarDate, index) => ({ calendarDate, ...summary, ...(index === 1 && { pulseOx: null }) })) });
    }
    if (service === "metrics-service") return send(200, days(...last).flatMap((calendarDate, index) => (index === 1 ? [] : { generic: { calendarDate, vo2MaxPreciseValue: 47.3, vo2MaxValue: 47 } })));
    if (service === "usersummary-service") return send(200, days(...last).map((calendarDate) => ({ calendarDate, totalSteps: 8240 })));
    if (service === "wellness-service") return send(200, { calendarDate: url.searchParams.get("date"), restingHeartRate: 53 });
  }
  // Nur für Tests: Störung für ein einzelnes Konto ein- und ausschalten. „daten“ stört nur Herunterladen und Löschen, der Name einer Tabelle nur diese. Die Anmeldung geht dann weiter.
  if (route === "POST /stoerung") {
    users.get(body.email).broken = body.broken;
    return send(200, {});
  }
  // Empfang und Import schreiben mit dem Schlüssel des Servers, die Seite „Konto“ mit der Anmeldung der Person.
  if (url.pathname.startsWith("/rest/v1/") && !request.headers.authorization) {
    const { apikey = "", prefer = "" } = request.headers;
    const answer = await asServer(url, { method: request.method, headers: { apikey, prefer }, body: JSON.stringify(body), signal: AbortSignal.timeout(5_000) });
    const text = await answer.text();
    return send(answer.status, text ? JSON.parse(text) : undefined);
  }
  // Verwaltung der Konten, nur mit dem Schlüssel des Servers: anlegen und die Einwilligung vermerken.
  if (request.headers.apikey === "sb_secret_test" && route === "POST /admin/users") {
    if (body.email.startsWith("unklar")) return fail(500, "unexpected_failure");
    if (users.has(body.email)) return fail(422, "email_exists");
    await addUser({ id: randomUUID(), email: body.email });
    return send(200, describe(users.get(body.email)));
  }
  if (request.headers.apikey === "sb_secret_test" && route.startsWith("PUT /admin/users/")) {
    const user = [...users.values()].find(({ id }) => id === url.pathname.split("/").at(-1));
    if (user?.broken) return fail(503, "unexpected_failure");
    if (!user) return fail(404, "user_not_found");
    user.consent = body.app_metadata.consent;
    return send(200, describe(user));
  }
  if (request.headers.apikey !== "sb_publishable_test") return fail(401, "no_authorization");

  if (route === "POST /token") {
    if (url.searchParams.get("grant_type") === "refresh_token") {
      const known = refreshTokens.get(body.refresh_token);
      if (known?.user.broken === true) return fail(503, "unexpected_failure");
      return known && exists(known.user) ? send(200, createSession(known.user, known.id)) : fail(400, "refresh_token_not_found");
    }
    if (body.email.startsWith("gesperrt")) return fail(429, "over_request_rate_limit");
    if (body.email.startsWith("stoerung")) return fail(500, "unexpected_failure");
    if (body.password !== PASSWORD || deleted.has(body.email)) return fail(400, "invalid_credentials");
    if (body.email.startsWith("unklar")) return fail(400, "invalid_credentials");
    // Die übrigen Tests haben schon zugestimmt. Nur Konten aus der Registrierung und „neu-…“ fragt die App danach.
    if (!users.has(body.email)) await addUser({ id: randomUUID(), email: body.email, consent: body.email.startsWith("neu-") ? undefined : CONSENT_VERSION });
    return send(200, createSession(users.get(body.email)));
  }

  const session = tokens.get(request.headers.authorization?.replace("Bearer ", ""));
  if (!session) return fail(403, "bad_jwt");
  const { user, id: sessionId } = session;
  if (user.broken === true || (user.broken === "daten" && url.pathname.startsWith("/rest/v1/rpc/")) || url.pathname === `/rest/v1/${user.broken}`) return fail(503, "unexpected_failure");

  if (url.pathname.startsWith("/rest/v1/")) {
    const { status, data } = await restAs(database, { sub: user.id, role: "authenticated", aal: "aal1" }, request.method, url, body);
    if (status === 200 && url.pathname === "/rest/v1/rpc/delete_my_account") {
      users.delete(user.email);
      deleted.add(user.email);
    }
    return send(status, data);
  }
  if (!exists(user)) return fail(403, "user_not_found");
  if (route === "GET /user") return send(200, describe(user));
  if (route === "POST /logout") {
    const all = url.searchParams.get("scope") !== "local";
    for (const list of [tokens, refreshTokens]) {
      for (const [token, entry] of list) if (entry.id === sessionId || (all && entry.user === user)) list.delete(token);
    }
    return send(204);
  }
  return fail(404, "not_found");
});

server.listen(PORT);
