import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { record, xml, zip } from "../support/export";
import { createKey, expectReadable, setBroken, signIn } from "../support/konto";
import { API } from "../support/ports";

// Alles erfunden. Das Training war gestern um 17 Uhr UTC und dauerte 40 Minuten.
const SECONDS = 2400;
const START = Date.parse(`${new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)}T17:00:00Z`);
const time = (second: number) => new Date(START + second * 1000).toISOString().replace(".000Z", "+00:00");
const stage = (page: Page) => page.getByRole("region", { name: "Puls", exact: true });
const zones = (page: Page) => page.getByRole("region", { name: "Wie hoch dein Puls war" });

/** Legt das Training an und öffnet es. */
async function train(page: Page, request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const id = crypto.randomUUID();
  const headers = { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` };
  await request.post(`${API}/rest/v1/weight_entries`, { headers, data: { day: "2026-01-10", weight: 90 } });
  const added = await request.post(`${API}/rest/v1/workouts`, { headers, data: { id, started_at: time(0), time_zone: "Europe/Berlin", seconds: SECONDS, name: "Oberkörper A", program: "gym", goal: "build", kcal: 210, sets: [{ exercise: "bankdruecken", set: 1, reps: 8, weight: 60 }] } });
  expect(added.ok(), await added.text()).toBe(true);
  await page.goto(`/eintragen/training/verlauf/${id}`);
  return id;
}
/** Schickt einen Tag so wie der Kurzbefehl: 10 Minuten bei 100, 20 bei 140, 10 bei 180. */
async function sendDay(request: APIRequestContext, key: string) {
  const beats = Array.from({ length: SECONDS / 5 }, (_, at) => [time(at * 5), time(at * 5), at < 120 ? "100" : at < 360 ? "140" : "180", "count/min", "Apple Watch von Test"].join("\t"));
  const burned = Array.from({ length: SECONDS / 60 }, (_, at) => [time(at * 60), time(at * 60 + 60), "8", "kcal", "Apple Watch von Test"].join("\t"));
  for (const [type, rows] of [["Heart Rate", beats], ["Active Calories", burned]] as const) {
    const answer = await request.post("/api/ingest/health", { headers: { authorization: `Bearer ${key}` }, data: `type: ${type}\nday: ${time(0).slice(0, 10)}\ntimeZone: Europe/Berlin\nas: rows\n\n${rows.join("\n")}` });
    expect(answer.status(), await answer.text()).toBe(200);
  }
}

test("der Puls kommt von der Uhr dazu, die Kurve lässt sich durchziehen, und gemessene Kalorien ersetzen die geschätzten", async ({ page, request }) => {
  const email = await signIn(page);
  const key = await createKey(page);
  await train(page, request, email);
  await expect(page.getByText("Kalorien geschätzt.")).toBeVisible();
  await expect(stage(page)).toHaveCount(0);

  await sendDay(request, key);
  await page.reload();
  await expect(stage(page).getByRole("definition")).toContainText(["140", "180", "40:00", "380"]);
  await expect(page.getByText("Kalorien geschätzt.")).toHaveCount(0);
  await expect(zones(page).getByRole("listitem")).toContainText([/Hoch.*ab 144.*10 Min/, /Mittel.*ab 117.*20 Min/, /Ruhig.*unter 117.*10 Min/]);
  await expect(zones(page)).toContainText("höchsten Puls in den 90 Tagen bis zu diesem Training: 180");

  const slider = page.getByRole("slider", { name: "Zeitpunkt im Training" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "Minute 1: 100 Schläge pro Minute");
  const box = (await slider.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(slider).toHaveAttribute("aria-valuetext", /^Minute 2[01]: 140 Schläge pro Minute$/);

  // Lässt er sich nicht laden, bleibt das Training.
  await setBroken(request, email, "workout_pulse");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Oberkörper A" })).toBeVisible();
  await expect(stage(page)).toHaveCount(0);
});

test("der Import nimmt den Puls der Uhr zu einem Lauf mit", async ({ page }) => {
  await signIn(page);
  const from = Date.parse("2026-03-10T17:00:00Z");
  const at = (second: number) => new Date(from + second * 1000).toISOString().replace("T", " ").replace(".000Z", " +0000");
  const beats = Array.from({ length: 220 }, (_, index) => record("heart", at(index * 5 - 50), at(index * 5 - 50), index < 10 || index > 210 ? 199 : 150));
  const fixes = Array.from({ length: 1001 }, (_, second) => `<trkpt lon="-40" lat="${(second * 3) / 111_194.93}"><ele>10</ele><time>${new Date(from + second * 1000).toISOString()}</time></trkpt>`);
  await page.goto("/trends/archiv");
  await page.getByLabel("Export aus Apple Health").setInputFiles({ name: "Export.zip", mimeType: "application/zip", buffer: zip({
    "apple_health_export/Export.xml": xml([record("pulse", "2026-03-10 00:00:00 +0100", "2026-03-10 23:00:00 +0100", 52), ...beats, ' <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="17" durationUnit="min"><WorkoutRoute><FileReference path="/workout-routes/a.gpx"/></WorkoutRoute></Workout>'], "2026-03-20 09:00:00 +0100"),
    "apple_health_export/workout-routes/a.gpx": `<gpx><trk><trkseg>${fixes.join("")}</trkseg></trk></gpx>`,
  }) });
  await page.getByRole("button", { name: "In die App laden" }).click();
  await page.getByRole("link", { name: "Strecken ansehen" }).click();
  await page.getByRole("region", { name: "Deine Strecken" }).getByRole("link").first().click();
  await expect(page.getByRole("region", { name: "Strecke", exact: true })).toBeVisible();
  await expect(stage(page).getByRole("definition")).toContainText(["150", "150"]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar, auch mit größter Schrift: ${colorScheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const email = await signIn(page);
    const key = await createKey(page);
    await sendDay(request, key);
    // Der Tag war schon da, als das Training dazukam. Dann kommt der Puls erst mit der nächsten Übertragung.
    await train(page, request, email);
    await expect(page.getByText("steht hier meist am nächsten Morgen dein Puls")).toBeVisible();
    await sendDay(request, key);
    await page.reload();
    await expect(stage(page)).toBeVisible();
    await expectReadable(page, 10);
    await page.evaluate(() => document.documentElement.style.setProperty("font-size", "310%"));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}
