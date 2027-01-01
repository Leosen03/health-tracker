import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { splitMetrics, type Metric } from "../empfang/pruefen";
import { fetchGarmin, fetchGarminExtras, garminDays } from "./abrufen";

const KEY = "erfundener-schluessel";
const TOKEN = "erfundenes-token";
const DAYS = ["2026-01-14", "2026-01-15", "2026-01-16"];
const TODAY = "2026-01-16";

/** Nachgestelltes Garmin: Antworten je Dienst, in der Form der Probe vom 31.12.2026. Die Zahlen sind erfunden. */
type Answer = { status?: number; body?: unknown };
let garmin: { token: Answer; sleep: Answer; hrv: Answer; steps: Answer; pulse: (day: string) => Answer; summaries: Answer; vo2max: Answer };
let asked: string[];
const printed: unknown[][] = [];

beforeEach(() => {
  asked = [];
  printed.length = 0;
  for (const name of ["log", "info", "warn", "error"] as const) vi.spyOn(console, name).mockImplementation((...args) => void printed.push(args));
  garmin = {
    token: { body: TOKEN },
    sleep: { body: [{ calendarDate: "2026-01-15", sleepTimeSeconds: 27_000 }, { calendarDate: "2026-01-16", sleepTimeSeconds: 25_229 }] },
    hrv: { body: { userProfilePk: 1, hrvSummaries: [{ calendarDate: "2026-01-16", lastNightAvg: 58, weeklyAvg: 61 }] } },
    steps: { body: [{ calendarDate: "2026-01-15", totalSteps: 8240 }, { calendarDate: "2026-01-16", totalSteps: 310 }] },
    pulse: (day) => ({ body: { calendarDate: day, restingHeartRate: 54, minHeartRate: 47, lastSevenDaysAvgRestingHeartRate: 55 } }),
    // In der Form der amtlichen Beschreibung, mit einer echten Uhr noch nicht geprüft.
    summaries: { body: { data: [
      { calendarDate: "2026-01-14", source: "garmin", bodyBattery: { minValue: 12, maxValue: 78 }, stress: { avgLevel: 33, maxLevel: 91 }, pulseOx: { avgValue: 96, minValue: 90 }, heartRate: { restingValue: 47 } },
      { calendarDate: "2026-01-15", source: "garmin", bodyBattery: { minValue: 20, maxValue: 85 }, stress: { avgLevel: 27 } },
      { calendarDate: "2026-01-16", source: "garmin", bodyBattery: { maxValue: 60 }, stress: { avgLevel: 40 }, pulseOx: { avgValue: 95 } },
    ] } },
    vo2max: { body: [{ generic: { calendarDate: "2026-01-14", vo2MaxPreciseValue: 47.3, vo2MaxValue: 47 }, cycling: { calendarDate: "2026-01-14", vo2MaxPreciseValue: 52.1 } }, { generic: { calendarDate: "2026-01-15", vo2MaxValue: 48 } }] },
  };
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    // Wie echt: Ein Zeilenumbruch im Schlüssel scheitert hier, und der Fehlertext enthält ihn.
    const authorization = new Headers(init.headers).get("authorization");
    asked.push(url.pathname + url.search);
    const service = url.pathname.split("/")[1];
    if (service === "personalapitoken-service") return answer(authorization === `ApiKey ${KEY}` && init.method === "POST" ? garmin.token : { status: 401 });
    if (authorization !== `Bearer ${TOKEN}`) return answer({ status: 401 });
    if (service === "sleep-service") return answer(garmin.sleep);
    if (service === "hrv-service") return answer(garmin.hrv);
    if (service === "usersummary-service") return answer(url.pathname.endsWith("dailysummaries") ? garmin.summaries : garmin.steps);
    if (service === "metrics-service") return answer(garmin.vo2max);
    return answer(garmin.pulse(url.searchParams.get("date")!));
  });
});
afterEach(() => {
  // Gilt für jeden Test: Weder Schlüssel noch Token noch Werte stehen im Protokoll.
  expect(printed).toEqual([]);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = ({ status = 200, body }: Answer) => new Response(body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), { status });

describe("Holen und umrechnen", () => {
  it("liefert alle vier Werte", async () => {
    expect(await fetchGarmin(KEY, DAYS, [TODAY])).toEqual({
      error: null,
      metrics: [
        { day: "2026-01-15", metric: "sleep_minutes", value: 450 },
        { day: "2026-01-16", metric: "sleep_minutes", value: 420 },
        { day: "2026-01-16", metric: "hrv_garmin", value: 58 },
        { day: "2026-01-15", metric: "steps", value: 8240 },
        { day: "2026-01-16", metric: "resting_hr", value: 54 },
      ],
    });
  });

  it("fragt genau den Zeitraum und beim Ruhepuls nur die gewünschten Tage", async () => {
    await fetchGarmin(KEY, DAYS, ["2026-01-16", "2026-01-14"]);
    expect(asked).toEqual([
      "/personalapitoken-service/personal-api/personal-api-key/token",
      "/sleep-service/sleep/dailySleepSummariesByDate?startDate=2026-01-14&endDate=2026-01-16",
      "/hrv-service/hrv/daily/2026-01-14/2026-01-16",
      "/usersummary-service/stats/steps/daily/2026-01-14/2026-01-16",
      "/wellness-service/wellness/dailyHeartRate?date=2026-01-16",
      "/wellness-service/wellness/dailyHeartRate?date=2026-01-14",
    ]);
  });

  it("nimmt Schritte nur von abgeschlossenen Tagen", async () => {
    const { metrics } = await fetchGarmin(KEY, DAYS, []);
    expect(metrics.filter(({ metric }) => metric === "steps").map(({ day }) => day)).toEqual(["2026-01-15"]);
  });

  it("nimmt nie den niedrigsten Puls oder den Wochenschnitt, wenn der Ruhepuls fehlt", async () => {
    garmin.pulse = (day) => ({ body: { calendarDate: day, minHeartRate: 47, lastSevenDaysAvgRestingHeartRate: 55 } });
    const { metrics, error } = await fetchGarmin(KEY, DAYS, [TODAY]);
    expect(metrics.filter(({ metric }) => metric === "resting_hr")).toEqual([]);
    expect(error).toBeNull();
  });

  it("verwirft einen Ruhepuls, der zu einem anderen Tag gehört", async () => {
    garmin.pulse = () => ({ body: { calendarDate: "2026-01-10", restingHeartRate: 54 } });
    expect((await fetchGarmin(KEY, DAYS, [TODAY])).metrics.filter(({ metric }) => metric === "resting_hr")).toEqual([]);
  });

  it("überspringt Einträge ohne Datum, mit 0, ohne Wert oder mit einem Text", async () => {
    garmin.sleep.body = [{ deviceRemCapable: true }, null, { calendarDate: "2026-01-14", sleepTimeSeconds: 0 }, { calendarDate: "2026-01-15", sleepTimeSeconds: null }, { calendarDate: "2026-01-16", sleepTimeSeconds: "27000" }];
    garmin.hrv.body = { hrvSummaries: [{ calendarDate: "2026-01-16", lastNightAvg: null }, { calendarDate: "2026-01-15" }] };
    garmin.steps.body = [{ calendarDate: "2026-01-15", totalSteps: 0 }, { calendarDate: "2026-01-14", totalSteps: null }];
    expect(await fetchGarmin(KEY, DAYS, [])).toEqual({ metrics: [], error: null });
  });

  it("überspringt Tage, nach denen niemand gefragt hat", async () => {
    garmin.sleep.body = ["2026-01-13", "2026-01-17", "kaputt"].map((calendarDate) => ({ calendarDate, sleepTimeSeconds: 27_000 }));
    expect((await fetchGarmin(KEY, DAYS, [])).metrics.filter(({ metric }) => metric === "sleep_minutes")).toEqual([]);
  });

  it("rundet Schlaf auf ganze Minuten, unter einer halben Minute gibt es keinen Wert", async () => {
    garmin.sleep.body = [{ calendarDate: "2026-01-14", sleepTimeSeconds: 29 }, { calendarDate: "2026-01-15", sleepTimeSeconds: 27_029 }, { calendarDate: "2026-01-16", sleepTimeSeconds: 27_030 }];
    expect((await fetchGarmin(KEY, DAYS, [])).metrics.filter(({ metric }) => metric === "sleep_minutes").map(({ value }) => value)).toEqual([450, 451]);
  });

  it.each([
    ["steps", 1, 200_000],
    ["resting_hr", 20, 200],
    ["sleep_minutes", 1, 1_440],
    ["hrv_garmin", 1, 500],
  ] as const)("hält bei %s die Grenzen aus dem Vertrag ein", async (metric, min, max) => {
    const ask = async (value: number) => {
      garmin.sleep.body = [{ calendarDate: "2026-01-15", sleepTimeSeconds: value * 60 }];
      garmin.hrv.body = { hrvSummaries: [{ calendarDate: "2026-01-15", lastNightAvg: value }] };
      garmin.steps.body = [{ calendarDate: "2026-01-15", totalSteps: value }];
      garmin.pulse = () => ({ body: { restingHeartRate: value } });
      return (await fetchGarmin(KEY, DAYS, ["2026-01-15"])).metrics.some((item) => item.metric === metric);
    };
    expect([await ask(min - 1), await ask(min), await ask(max), await ask(max + 1)]).toEqual([false, true, true, false]);
    // Dieselben Grenzen wie der Empfang. HRV von Garmin kennt er nicht, dort zählt nur der Vertrag.
    if (metric === "hrv_garmin") return;
    const received = (value: number) => splitMetrics({ timeZone: "Europe/Berlin", dailyMetrics: [{ day: "2026-01-15", metric: metric satisfies Metric, value }] }, new Date("2026-01-20T12:00:00Z")).accepted.length > 0;
    expect([min - 1, min, max, max + 1].map(received)).toEqual([false, true, true, false]);
  });

  it("kommt mit einer leeren Antwort (204) zurecht", async () => {
    garmin.sleep = garmin.hrv = garmin.steps = { status: 204 };
    garmin.pulse = () => ({ status: 204 });
    expect(await fetchGarmin(KEY, DAYS, [TODAY])).toEqual({ metrics: [], error: null });
  });

  it("nimmt das Token auch in Anführungszeichen", async () => {
    garmin.token.body = `"${TOKEN}"\n`;
    expect((await fetchGarmin(KEY, DAYS, [])).error).toBeNull();
  });
});

describe("Fehler", () => {
  it("meldet einen abgelaufenen oder falschen Schlüssel und fragt nichts weiter", async () => {
    expect(await fetchGarmin("anderer-schluessel", DAYS, [TODAY])).toEqual({ metrics: [], error: "KEY_REJECTED" });
    expect(asked).toHaveLength(1);
  });

  it("meldet einen Schlüssel, der mitten im Abruf gelöscht wird, und behält das schon Geholte", async () => {
    garmin.hrv = { status: 401 };
    const { metrics, error } = await fetchGarmin(KEY, DAYS, [TODAY]);
    expect(error).toBe("KEY_REJECTED");
    expect(metrics.map(({ metric }) => metric)).toEqual(["sleep_minutes", "sleep_minutes"]);
  });

  it.each([["beim Token", 1], ["beim Schlaf", 2]])("hört bei „zu viele Anfragen“ sofort auf, %s", async (where, count) => {
    garmin[where === "beim Token" ? "token" : "sleep"] = { status: 429 };
    expect(await fetchGarmin(KEY, DAYS, [TODAY])).toEqual({ metrics: [], error: "RATE_LIMITED" });
    expect(asked).toHaveLength(count);
  });

  it("holt den Rest, wenn nur eine Abfrage scheitert", async () => {
    garmin.sleep = { status: 500, body: "Fehler mit Namen" };
    const { metrics, error } = await fetchGarmin(KEY, DAYS, [TODAY]);
    expect(error).toBe("UNAVAILABLE");
    expect(metrics.map(({ metric }) => metric)).toEqual(["hrv_garmin", "steps", "resting_hr"]);
  });

  it("meldet den abgelehnten Schlüssel, auch wenn vorher schon etwas anderes gescheitert ist", async () => {
    garmin.sleep = { status: 500 };
    garmin.hrv = { status: 401 };
    expect(await fetchGarmin(KEY, DAYS, [TODAY])).toEqual({ metrics: [], error: "KEY_REJECTED" });
  });

  it.each([["eine Liste", []], ["nichts Lesbares", "null"]])("meldet beim Ruhepuls eine andere Form: %s", async (_, body) => {
    garmin.pulse = () => ({ body });
    expect((await fetchGarmin(KEY, DAYS, [TODAY])).error).toBe("UNAVAILABLE");
  });

  it("wartet nicht ewig auf Garmin", async () => {
    // Die Frist ist hier sofort um. Ohne Frist käme nie eine Antwort.
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    vi.stubGlobal("fetch", (_: string, { signal }: RequestInit) => new Promise((_resolve, reject) => { if (signal?.aborted) reject(signal.reason); }));
    expect(await fetchGarmin(KEY, DAYS, [TODAY])).toEqual({ metrics: [], error: "UNAVAILABLE" });
  }, 2_000);

  it("probiert beim Ruhepuls nicht jeden Tag, wenn Garmin nicht antwortet", async () => {
    garmin.pulse = () => ({ status: 503 });
    expect((await fetchGarmin(KEY, DAYS, DAYS)).error).toBe("UNAVAILABLE");
    expect(asked.filter((path) => path.includes("dailyHeartRate"))).toHaveLength(1);
  });

  it.each([
    ["eine Seite statt Daten", "<html>Wartung</html>"],
    ["eine andere Form", { message: "neu" }],
  ])("hält %s nicht für einen Tag ohne Werte", async (_, body) => {
    garmin.sleep.body = garmin.hrv.body = garmin.steps.body = body;
    expect(await fetchGarmin(KEY, DAYS, [])).toEqual({ metrics: [], error: "UNAVAILABLE" });
  });

  it.each([["leer", undefined], ["eine Seite", "<html>Wartung heute</html>"], ["eine Seite ohne Leerzeichen", "<html>Wartung</html>"], ["JSON", { access_token: TOKEN }]])("nimmt kein Token an, das keins ist: %s", async (_, body) => {
    garmin.token = { body };
    expect(await fetchGarmin(KEY, DAYS, [])).toEqual({ metrics: [], error: "UNAVAILABLE" });
    expect(asked).toHaveLength(1);
  });

  it("verrät nichts, wenn die Verbindung abbricht oder der Schlüssel nicht gesendet werden kann", async () => {
    // Der echte Fehlertext nennt den Inhalt der Kopfzeile, also den Schlüssel.
    expect(await fetchGarmin(`${KEY}\nzweite-zeile`, DAYS, [])).toEqual({ metrics: [], error: "UNAVAILABLE" });
    vi.stubGlobal("fetch", async () => { throw new TypeError(`fetch failed ${KEY}`); });
    expect(await fetchGarmin(KEY, DAYS, [TODAY])).toEqual({ metrics: [], error: "UNAVAILABLE" });
  });
});

describe("Tage", () => {
  const days = (now: string, count: number, timeZone = "Europe/Berlin") => garminDays(new Date(now), timeZone, count);

  it("wechselt um Mitternacht am Ort", () => {
    expect(days("2026-01-15T22:59:59Z", 1)).toEqual(["2026-01-15"]);
    expect(days("2026-01-15T23:00:00Z", 1)).toEqual(["2026-01-16"]);
    expect(days("2026-01-15T23:00:00Z", 1, "America/New_York")).toEqual(["2026-01-15"]);
  });

  it("lässt an beiden Zeitumstellungen keinen Tag aus und nennt keinen doppelt", () => {
    expect(days("2026-03-29T22:30:00Z", 3)).toEqual(["2026-03-28", "2026-03-29", "2026-03-30"]);
    expect(days("2026-10-25T22:30:00Z", 3)).toEqual(["2026-10-23", "2026-10-24", "2026-10-25"]);
    expect(days("2026-10-25T23:30:00Z", 3)).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
  });

  it("reicht über den Jahreswechsel, und die Nacht zählt zum neuen Jahr", async () => {
    const list = days("2027-01-01T08:00:00Z", 2);
    expect(list).toEqual(["2026-12-31", "2027-01-01"]);
    garmin.sleep.body = [{ calendarDate: "2027-01-01", sleepTimeSeconds: 27_000 }];
    expect((await fetchGarmin(KEY, list, [])).metrics).toContainEqual({ day: "2027-01-01", metric: "sleep_minutes", value: 450 });
  });
});

describe("Weitere Werte", () => {
  const extras = async () => (await fetchGarminExtras(KEY, DAYS)).values.map(({ day, metric, value }) => `${day.slice(8)} ${metric} ${value}`);

  it("liefert Body Battery, Stress, Blutsauerstoff und VO₂max, nur für abgeschlossene Tage", async () => {
    expect(await fetchGarminExtras(KEY, DAYS)).toMatchObject({ error: null });
    expect(await extras()).toEqual([
      "14 body_battery_high 78", "14 stress 33", "14 oxygen_saturation 96", "15 body_battery_high 85", "15 stress 27", "14 vo2max 47.3", "15 vo2max 48",
    ]);
  });

  it("nennt zu jedem Wert die Einheit und fragt nur bis gestern", async () => {
    const { values } = await fetchGarminExtras(KEY, DAYS);
    expect(Object.fromEntries(values.map(({ metric, unit }) => [metric, unit]))).toEqual({ body_battery_high: "points", stress: "points", oxygen_saturation: "%", vo2max: "ml/kg/min" });
    expect(asked).toEqual([
      "/personalapitoken-service/personal-api/personal-api-key/token",
      "/usersummary-service/v2/dailysummaries?startDate=2026-01-14&endDate=2026-01-15",
      "/metrics-service/metrics/maxmet/daily/2026-01-14/2026-01-15",
    ]);
  });

  it.each<[string, object]>([
    ["nichts dazu", {}], ["leere Felder", { bodyBattery: null, stress: null, pulseOx: null }], ["0", { bodyBattery: { maxValue: 0 }, stress: { avgLevel: 0 }, pulseOx: { avgValue: 0 } }],
    ["Garmins Zeichen für „nicht gemessen“", { bodyBattery: { maxValue: -1 }, stress: { avgLevel: -1 } }], ["mehr als möglich", { bodyBattery: { maxValue: 101 }, stress: { avgLevel: 101 }, pulseOx: { avgValue: 101 } }],
    ["Text statt Zahl", { bodyBattery: { maxValue: "78" }, stress: "33" }], ["eine andere Quelle", { source: "fitbit", stress: { avgLevel: 33 } }], ["ein Tag außerhalb", { calendarDate: "2025-12-24", stress: { avgLevel: 33 } }],
  ])("%s ergibt keinen Wert", async (_, row) => {
    garmin.summaries = { body: { data: [null, { calendarDate: "2026-01-14", source: "garmin", ...row }] } };
    garmin.vo2max = { body: [null, {}, { generic: null }, { generic: { calendarDate: "2026-01-14", vo2MaxPreciseValue: 0 } }, { cycling: { calendarDate: "2026-01-14", vo2MaxPreciseValue: 52 } }] };
    expect(await fetchGarminExtras(KEY, DAYS)).toEqual({ values: [], error: null });
  });

  it("keine Daten (204) sind kein Fehler", async () => {
    garmin.summaries = { status: 204 };
    garmin.vo2max = { status: 204 };
    expect(await fetchGarminExtras(KEY, DAYS)).toEqual({ values: [], error: null });
  });

  it.each<[string, Answer]>([["gestört", { status: 500 }], ["in unbekannter Form", { body: { summaries: [] } }], ["kein JSON", { body: "<html>" }]])("Übersicht %s: VO₂max kommt trotzdem an", async (_, broken) => {
    garmin.summaries = broken;
    expect(await extras()).toEqual(["14 vo2max 47.3", "15 vo2max 48"]);
    expect((await fetchGarminExtras(KEY, DAYS)).error).toBe("UNAVAILABLE");
  });

  it("bei zu vielen Abfragen oder abgelehntem Schlüssel ist Schluss", async () => {
    garmin.summaries = { status: 429 };
    expect(await fetchGarminExtras(KEY, DAYS)).toEqual({ values: [], error: "RATE_LIMITED" });
    expect(asked).toHaveLength(2);
    expect(await fetchGarminExtras("anderer-schluessel", DAYS)).toEqual({ values: [], error: "KEY_REJECTED" });
  });
});
