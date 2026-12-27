import { type Page, expect, test } from "@playwright/test";
import { shiftDay } from "../../heute/rechnen";
import { befriend, button, found, join, open, other } from "../support/freunde";
import { createKey, expectReadable, packet, setBroken } from "../support/konto";

const today = new Date().toISOString().slice(0, 10);
const card = (page: Page, metric: string) => page.getByRole("list", { name: metric, exact: true }).getByRole("listitem");

/** Schritte und Ruhepuls an sieben Tagen, alle erfunden. */
async function measure(page: Page, steps: number, pulse: number) {
  await page.goto("/konto");
  const key = await createKey(page);
  const dailyMetrics = [1, 2, 3, 4, 5, 6, 7].flatMap((ago) => [{ day: shiftDay(today, -ago), metric: "steps", value: steps }, { day: shiftDay(today, -ago), metric: "resting_hr", value: pulse }]);
  expect((await page.request.post("/api/ingest", { data: { ...packet, dailyMetrics, sleepSegments: [] }, headers: { authorization: `Bearer ${key}` } })).status()).toBe(200);
}
/** Steht der Wert irgendwo im Quelltext, roh oder gerundet? */
async function contains(page: Page, ...secrets: string[]) {
  const text = (await page.content()).replace(/<[^>]*>/g, "");
  return secrets.filter((secret) => text.includes(secret));
}

/** Steht der Wert noch auf dem Bildschirm oder in dem, was der Server jetzt schickt? Der Quelltext des offenen Dokuments nennt noch, was es beim ersten Laden zeigte. */
async function stillShown(page: Page, secret: string) {
  const fresh = await (await page.request.get(page.url())).text();
  return (await page.locator("body").innerText()).includes(secret) || fresh.replace(/<[^>]*>/g, "").includes(secret);
}

test("Werte nebeneinander, nur vereinbarte, und nach dem Austritt sofort nichts mehr", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const [jona, mika] = [await other(browser, baseURL), await other(browser, baseURL)];
  await measure(page, 5000, 55.41);
  await measure(jona.page, 8012, 62.37);
  await measure(mika.page, 3000, 71.73);
  await befriend(me, jona);
  await befriend(me, mika);
  const id = await found(me, "Lauftreff", ["Schritte"], [jona, mika]);
  await expect(page.getByRole("heading", { name: "Noch niemand zum Vergleichen" })).toBeVisible();

  // Eingeladen: Ich sehe von Jona nichts, Jona nichts von mir.
  await jona.page.goto(`/wir/gruppe/${id}`);
  await expect(jona.page.getByRole("heading", { name: "Du bist nicht in dieser Gruppe" })).toBeVisible();
  await jona.page.goto(`/wir/einladung/${id}`);
  expect(await contains(jona.page, "5.000", "5000")).toEqual([]);
  expect(await contains(page, "8.000", "8012", "3.000")).toEqual([]);

  await join(jona, id);
  await expect(card(jona.page, "Schritte")).toHaveText([/Du8\.000Schnitt aus 7 Tagen/, new RegExp(`${me.name}5\\.000Schnitt aus 7 Tagen`)]);
  await page.reload();
  await expect(card(page, "Schritte")).toHaveText([new RegExp(`${jona.name}8\\.000`), /Du5\.000/]);
  // Weder der genaue Schnitt noch der nicht vereinbarte Ruhepuls stehen irgendwo, und von der eingeladenen Person gar nichts.
  expect(await contains(page, "8012", "62.37", "62 Schläge", "3.000", "71.73")).toEqual([]);
  await expect(page.getByText("Ruhepuls")).toHaveCount(0);
  await expectReadable(page, 20);

  // Der Zurück-Knopf der App zeigt nach dem Austritt nichts Gemerktes.
  await page.goto(`/wir/gruppe/${id}`);
  await expect(card(page, "Schritte")).toHaveCount(2);
  expect(await stillShown(page, "8.000")).toBe(true); // Gegenprobe: Die Suche findet, was wirklich da ist.
  await page.getByRole("link", { name: "Wir", exact: true }).first().click();
  await expect(page).toHaveURL(/\/wir$/);
  jona.page.once("dialog", (dialog) => dialog.accept());
  await button(jona.page, "Gruppe verlassen", "Lauftreff").click();
  await expect(jona.page).toHaveURL(/\/wir$/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${id}$`));
  await expect(page.getByRole("heading", { name: "Noch niemand zum Vergleichen" })).toBeVisible();
  expect(await stillShown(page, "8.000")).toBe(false);
  await jona.page.goBack();
  await expect(jona.page.getByRole("heading", { name: "Du bist nicht in dieser Gruppe" })).toBeVisible();
  expect(await stillShown(jona.page, "5.000")).toBe(false);

  // Eine offene Seite fragt nach, wenn man in die App zurückkehrt.
  await join(mika, id);
  await page.goto(`/wir/gruppe/${id}`, { waitUntil: "networkidle" });
  await expect(card(page, "Schritte")).toHaveCount(2);
  mika.page.once("dialog", (dialog) => dialog.accept());
  await button(mika.page, "Gruppe verlassen", "Lauftreff").click();
  await expect(mika.page).toHaveURL(/\/wir$/);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("heading", { name: "Noch niemand zum Vergleichen" })).toBeVisible();
  for (const { page: opened } of [jona, mika]) await opened.context().close();
});

test("alle Messwerte: vom Gewicht nur Zahl und Datum, fehlende Werte sind keine 0", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await befriend(me, jona);
  // Über die App eingetragen, mit einer Notiz, die niemand sehen darf.
  await jona.page.goto("/trends/gewicht");
  await jona.page.getByLabel("Größe in cm").fill("180");
  await jona.page.getByLabel("Alter").fill("30");
  await jona.page.getByRole("button", { name: "Profil speichern" }).click();
  await jona.page.getByRole("button", { name: "Erste Messung eintragen" }).click();
  const dialog = jona.page.getByRole("dialog", { name: /Messung/ });
  await dialog.getByLabel("Datum").fill(shiftDay(today, -1));
  await dialog.getByLabel("Gewicht in kg").fill("82.4");
  await dialog.getByLabel(/Notiz/).fill("GEHEIME-NOTIZ");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();

  const id = await found(me, "Alles", ["Schritte", "Schlafdauer", "Ruhepuls", "HRV der Apple Watch", "HRV der Garmin-Uhr", "Gewicht", "Gym"], [jona]);
  await join(jona, id);
  await page.reload();
  await expect(card(page, "Gewicht")).toHaveText([/Du\s*keine Angabe/, new RegExp(`${jona.name}82,4 kgam \\d+\\. `)]);
  await expect(card(page, "Gym")).toHaveText([/Du\s*keine Angabe/, /keine Angabe$/]);
  expect(await contains(page, "GEHEIME-NOTIZ")).toEqual([]);
  await page.setViewportSize({ width: 320, height: 568 });
  await expectReadable(page, 40);
  await jona.page.context().close();
});

test("ist nur der Vergleich gestört, kann man trotzdem austreten", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await befriend(me, jona);
  const id = await found(me, "Lauftreff", ["Schritte"], [jona]);
  await join(jona, id);
  await setBroken(page.request, me.email, "rpc/compare_group");
  await page.goto(`/wir/gruppe/${id}`);
  await expect(page.getByRole("heading", { name: "Der Vergleich ist gerade nicht erreichbar" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Mitglieder" }).getByRole("listitem")).toHaveCount(2);
  page.once("dialog", (dialog) => dialog.accept());
  await button(page, "Gruppe verlassen", "Lauftreff").click();
  await expect(page).toHaveURL(/\/wir$/);
  await jona.page.reload();
  await expect(jona.page.getByRole("heading", { name: "Noch niemand zum Vergleichen" })).toBeVisible();
  await jona.page.context().close();
});

test("frisch geöffnet lädt die Gruppe nicht noch einmal nach", async ({ page }) => {
  // Wer währenddessen weitergeht, den holte Next.js im iPhone-Browser manchmal hierher zurück.
  const me = { page, ...(await open(page)) };
  const id = await found(me, "Allein", ["Schritte"]);
  const again: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname === `/wir/gruppe/${id}` && !request.isNavigationRequest()) again.push(request.url()); });
  await page.goto(`/wir/gruppe/${id}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Noch niemand zum Vergleichen" })).toBeVisible();
  expect(again).toEqual([]);
});

test("ohne Anmeldung führt die Gruppe zur Anmeldung", async ({ page }) => {
  await page.goto("/wir/gruppe/00000000-0000-4000-8000-0000000000aa");
  await expect(page).toHaveURL(/\/anmelden$/);
});
