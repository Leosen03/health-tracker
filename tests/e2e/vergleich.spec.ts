import { type Page, expect, test } from "@playwright/test";
import { shiftDay } from "../../heute/rechnen";
import { createKey, expectReadable, packet, signIn } from "../support/konto";

const PATH = "/wir/vergleich";
const today = new Date().toISOString().slice(0, 10);

/** Schritte und Ruhepuls an den letzten drei Tagen, alle erfunden. */
async function person(page: Page, steps: number, pulse: number) {
  await signIn(page);
  const key = await createKey(page);
  const dailyMetrics = [1, 2, 3].flatMap((ago) => [{ day: shiftDay(today, -ago), metric: "steps", value: steps }, { day: shiftDay(today, -ago), metric: "resting_hr", value: pulse }]);
  expect((await page.request.post("/api/ingest", { data: { ...packet, dailyMetrics, sleepSegments: [] }, headers: { authorization: `Bearer ${key}` } })).status()).toBe(200);
}
async function share(page: Page, name: string, on: boolean) {
  await page.goto("/konto/freigaben");
  // Verlässt der Test die Seite vor der Antwort, lädt die App sie neu und kommt dem nächsten Aufruf in die Quere.
  const answer = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/konto/freigaben"));
  await page.getByRole("switch", { name }).click();
  await (await answer).finished();
  await expect.poll(async () => (await (await page.request.get("/konto/export")).json()).daten.shares.length).toBe(on ? 1 : 0);
}
/** Steht der Wert irgendwo im Quelltext, gerundet mit Einheit oder roh? Die Einheit hat ein eigenes Element, deshalb wird ohne Elemente gesucht. */
async function contains(page: Page, pulse: number) {
  const source = await page.content();
  return source.includes(String(pulse)) || source.replace(/<[^>]*>/g, "").includes(`${Math.round(pulse)} Schläge/min`);
}
async function expectNothing(page: Page, secret: number) {
  await page.goto(PATH);
  await expect(page.getByText("Noch nichts zu vergleichen")).toBeVisible();
  // Auch im Quelltext der Seite darf nichts Fremdes stehen.
  expect(await contains(page, secret)).toBe(false);
}

// Die Testdatenbank teilen sich alle Tests, deshalb steckt alles, was etwas freigibt, in einem Ablauf.
test("zu sehen ist nur, was beide freigegeben haben, und nach der Rücknahme sofort nichts mehr", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const other = await (await browser.newContext({ baseURL })).newPage();
  const [mine, theirs] = [55.41, 62.37];
  await person(page, 5000, mine);
  await person(other, 8000, theirs);
  await expectNothing(page, theirs);
  await share(other, "Ruhepuls", true);
  await expectNothing(page, theirs); // Nur der andere gibt frei.
  await expectNothing(other, mine); // Von dort aus gesehen: Nur ich gebe frei.
  await share(page, "Ruhepuls", true);
  await page.goto(PATH);
  await expect(page.getByRole("heading", { name: "Ruhepuls" })).toBeVisible();
  await expect(page.getByRole("main").locator("dl")).toHaveText(["Du55 Schläge/minAndere Person62 Schläge/min"]);
  expect(await contains(page, theirs)).toBe(true); // Gegenprobe: Die Suche findet, was wirklich da ist.
  await expectReadable(page, 8);
  // Auch der Zurück-Knopf in der App zeigt nichts Zurückgenommenes: Next.js merkt sich besuchte Seiten.
  await page.getByRole("link", { name: "Wir", exact: true }).first().click();
  await expect(page).toHaveURL("/wir");
  await share(other, "Ruhepuls", false);
  await page.goBack();
  await expect(page).toHaveURL(PATH);
  await expect(page.getByText("Noch nichts zu vergleichen")).toBeVisible();
  expect(await contains(page, theirs)).toBe(false);
  // Die offene Seite fragt nach, wenn man in die App zurückkehrt.
  await share(other, "Ruhepuls", true);
  await page.goto(PATH, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Ruhepuls" })).toBeVisible();
  await share(other, "Ruhepuls", false);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("Noch nichts zu vergleichen")).toBeVisible();
  // Nur der andere hat zurückgenommen, meine Freigabe bleibt an.
  await expectNothing(page, theirs);
  await share(page, "Ruhepuls", false);
  await other.context().close();
});

test("die Kachel unter Wir öffnet den Vergleich", async ({ page }) => {
  await signIn(page);
  await page.goto("/wir");
  const tile = page.getByRole("main").getByRole("link", { name: "Vergleich", exact: true });
  await expect(tile).not.toContainText("Stufe");
  await tile.click();
  await expect(page).toHaveURL(PATH);
  await expect(page.getByRole("heading", { level: 1, name: "Vergleich" })).toBeVisible();
});

test("frisch geöffnet lädt die Seite nicht noch einmal nach", async ({ page }) => {
  // Wer währenddessen weitergeht, den holte Next.js im iPhone-Browser manchmal hierher zurück.
  await signIn(page);
  const again: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname === PATH && !request.isNavigationRequest()) again.push(request.url()); });
  await page.goto(PATH, { waitUntil: "networkidle" });
  await expect(page.getByText("Noch nichts zu vergleichen")).toBeVisible();
  expect(again).toEqual([]);
});

test("ohne Anmeldung führt die Seite zur Anmeldung", async ({ page }) => {
  await page.goto(PATH);
  await expect(page).toHaveURL(/\/anmelden$/);
});
