import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { record, xml, zip } from "../support/export";
import { expectReadable, setBroken, signIn } from "../support/konto";
import { API } from "../support/ports";

// Alles erfunden, die Läufe liegen mitten im Atlantik.
const RUNS = "/eintragen/training/laeufe";
const METER = 1 / 111_194.93;
/** Ein Quadrat ab dem Start, jede Seite ein Viertel der Strecke, alle 3 m ein Punkt je Sekunde. */
function gpx(start: string, meters: number) {
  const side = meters / 4;
  const spot = (run: number) => { const [leg, rest] = [Math.floor(run / side), run % side]; return [[0, rest], [rest, side], [side, side - rest], [side - rest, 0], [0, 0]][Math.min(leg, 4)]!; };
  const points = Array.from({ length: meters / 3 + 1 }, (_, at) => { const [east, north] = spot(at * 3); return `<trkpt lon="${-40 + east! * METER}" lat="${north! * METER}"><ele>${10 + (at % 200) / 10}</ele><time>${new Date(Date.parse(start) + at * 1000).toISOString()}</time></trkpt>`; });
  return `<gpx><trk><trkseg>${points.join("")}</trkseg></trk></gpx>`;
}
const run = (path: string) => ` <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="17" durationUnit="min"><WorkoutRoute><FileReference path="/workout-routes/${path}"/></WorkoutRoute></Workout>`;
const file = () => ({ name: "Export.zip", mimeType: "application/zip", buffer: zip({
  "apple_health_export/Export.xml": xml([record("pulse", "2026-03-10 00:00:00 +0100", "2026-03-10 23:00:00 +0100", 52), run("a.gpx"), run("b.gpx")], "2026-03-20 09:00:00 +0100"),
  "apple_health_export/workout-routes/a.gpx": gpx("2026-03-10T17:00:00Z", 3000),
  "apple_health_export/workout-routes/b.gpx": gpx("2026-03-12T17:00:00Z", 6000),
}) });
async function load(page: Page) {
  await page.goto("/trends/archiv");
  await page.getByLabel("Export aus Apple Health").setInputFiles(file());
  await expect(page.getByRole("list", { name: "Gefunden" })).toContainText("2 Läufe");
  await page.getByRole("button", { name: "In die App laden" }).click();
  await expect(page.getByRole("heading", { name: "Alles da" })).toBeVisible();
}
const data = async (page: Page) => (await (await page.request.get("/konto/export")).json()).daten as { workouts: { id: string; distance_m: number | null; kcal: number | null }[]; workout_routes: { workout_id: string; points: number[][] }[] };
const routes = (page: Page) => page.getByRole("region", { name: "Deine Strecken" });
async function headersOf(request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  return { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` };
}

test("aus dem Export werden Läufe mit ihrer Form, ohne Ort, und zweimal laden legt nichts doppelt an", async ({ page, request }) => {
  const headers = await headersOf(request, await signIn(page));
  // Den ersten Lauf gibt es schon, von Hand eingetragen und ohne Strecke.
  const id = crypto.randomUUID();
  const added = await request.post(`${API}/rest/v1/workouts`, { headers, data: { id, started_at: "2026-03-10T17:03:00Z", time_zone: "Europe/Berlin", seconds: 1020, name: "Lauf", program: "lauf", goal: "build", kcal: 210, sets: [{ exercise: "laufen", set: 1, seconds: 1020 }] } });
  expect(added.ok(), await added.text()).toBe(true);
  const sent: string[] = [];
  page.on("request", (one) => one.url().endsWith("/api/import") && sent.push(one.postData() ?? ""));
  await load(page);
  // Was das Gerät verlässt, sind ganze Meter ab dem Start.
  expect(sent.join()).toContain('"routes"');
  // Ohne die Kennung der Person: Sie ist Zufall und enthält manchmal selbst „-40“.
  expect(sent.join().replace(/"person":"[^"]+"/g, "")).not.toMatch(/-40|-39|lat|lon/);
  const first = await data(page);
  expect(first.workouts).toHaveLength(2);
  expect(first.workout_routes).toHaveLength(2);
  expect(first.workouts.find((one) => one.id === id)!.kcal).toBe(210);

  await load(page);
  await expect(page.getByText("2 Strecken waren schon da.")).toBeVisible();
  expect(await data(page)).toMatchObject({ workouts: first.workouts, workout_routes: first.workout_routes });

  await page.getByRole("link", { name: "Strecken ansehen" }).click();
  await expect(routes(page).getByRole("link")).toHaveText([/Donnerstag, 12. März.*6,0 km/, /3,0 km.*pro km.*10. März/]);
  await routes(page).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1, name: "6,0 km" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Strecke", exact: true }).getByRole("term")).toHaveText(["Zeit", "pro km", "Anstieg"]);
  await expect(page.getByRole("region", { name: "Kilometer" }).getByRole("listitem")).toHaveCount(6);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Lauf löschen" }).click();
  await expect(routes(page).getByRole("link")).toHaveCount(1);
  expect((await data(page)).workout_routes).toHaveLength(1);
});

test("Unsinn nimmt der Import nicht an, und ein anderes Konto sieht keine Strecke", async ({ page, browser }) => {
  await signIn(page);
  let person = "";
  page.on("request", (one) => { if (one.url().endsWith("/api/import")) person = one.postDataJSON().person; });
  await load(page);
  const [route] = (await data(page)).workout_routes;
  for (const bad of [[], "x", Array(101).fill({})]) expect((await page.request.post("/api/import", { data: { person, routes: bad } })).status()).toBe(422);
  const place = { timeZone: "Europe/Berlin", startedAt: "2026-03-14T17:00:00.000Z", seconds: 60, meters: 200, climb: null, points: [[-40.123, 10.123, 0, 0], [-40.124, 10.124, 200, 60]] };
  expect(await (await page.request.post("/api/import", { data: { person, routes: [place] } })).json()).toEqual({ saved: 0, refused: 1, known: 0 });
  const other = await (await browser.newContext()).newPage();
  await signIn(other);
  await other.goto(`/eintragen/training/verlauf/${route!.workout_id}`);
  await expect(other.getByRole("region", { name: "Strecke", exact: true })).toHaveCount(0);
  await expect(other.getByRole("button", { name: "Lauf löschen" })).toHaveCount(0);
  await other.context().close();
});

test("lassen sich die Strecken nicht laden, bleiben die Läufe", async ({ page, request }) => {
  const email = await signIn(page);
  await load(page);
  await setBroken(request, email, "workout_routes");
  await page.goto(RUNS);
  await expect(page.getByRole("list", { name: "Deine Läufe" }).getByRole("listitem")).toHaveCount(2);
  await expect(routes(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lauf eintragen" })).toHaveCount(1);
});

test("auch Läufe, die älter sind als die letzten 50, lassen sich ansehen", async ({ page, request }) => {
  const headers = await headersOf(request, await signIn(page));
  const rows = Array.from({ length: 53 }, (_, ago) => ({ id: crypto.randomUUID(), started_at: new Date(Date.UTC(2024, 5, 30, 17) - ago * 86_400_000).toISOString(), time_zone: "Europe/Berlin", seconds: 1800, name: "Lauf", program: "lauf", goal: "keep", kcal: null, sets: [{ exercise: "laufen", set: 1, seconds: 1800 }], distance_m: 5000 }));
  const added = await request.post(`${API}/rest/v1/workouts`, { headers, data: rows });
  expect(added.ok(), await added.text()).toBe(true);
  await page.goto(RUNS);
  const list = page.getByRole("list", { name: "Deine Läufe" }).getByRole("listitem");
  await expect(list.first()).toContainText("30. Juni 2024");
  await page.getByRole("button", { name: "Alle anzeigen" }).click();
  await expect(list).toHaveCount(50);
  await page.getByRole("link", { name: "Ältere Läufe" }).click();
  await expect(list).toHaveCount(3);
  await expect(list.last()).toContainText("9. Mai 2024");
  await page.getByRole("link", { name: "Neueste Läufe" }).click();
  await expect(list).toHaveCount(5);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar, auch mit größter Schrift: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await signIn(page);
    await load(page);
    await page.goto(RUNS);
    for (const step of ["laeufe", "lauf"]) {
      if (step === "lauf") {
        await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
        await routes(page).getByRole("link").first().click();
        await expect(page.getByRole("heading", { name: "Kilometer" })).toBeVisible();
      }
      await expectReadable(page, 10);
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "310%"));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), step).toBe(0);
    }
  });
}
