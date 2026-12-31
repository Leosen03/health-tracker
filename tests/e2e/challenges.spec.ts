import { type Page, expect, test } from "@playwright/test";
import { befriend, button, found, join, open, other, region } from "../support/freunde";
import { createKey, expectReadable, packet, setBroken, signIn } from "../support/konto";

const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
/** Erfundene Schritte von heute. */
async function walk(page: Page, value: number) {
  await page.goto("/konto");
  const key = await createKey(page);
  const data = { ...packet, dailyMetrics: [{ day: today(), metric: "steps", value }], sleepSegments: [] };
  expect((await page.request.post("/api/ingest", { data, headers: { authorization: `Bearer ${key}` } })).status()).toBe(200);
}
const rows = (page: Page, name: string) => page.getByRole("list", { name, exact: true }).getByRole("listitem");
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const start = (page: Page) => page.getByRole("button", { name: "Challenge starten" });

test("Rennen: Werte sieht nur, wer mitmacht, und nach dem Aussteigen sind sie weg", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await Promise.all([walk(page, 6200), walk(jona.page, 8500)]);
  await befriend(me, jona);
  const group = await found(me, "Lauftreff", ["Schritte", "Schlafdauer"], [jona]);
  await join(jona, group);

  await page.goto(`/wir/gruppe/${group}`);
  await page.getByRole("link", { name: /Challenge starten/ }).click();
  await expect(heading(page, "Neue Challenge")).toBeVisible();
  // Für Schlaf gibt es keine Rangliste.
  await expect(page.getByRole("radio", { name: "Schlaf" })).toHaveCount(0);
  await page.getByRole("button", { name: "Höher" }).click();
  await expect(page.getByText("77.000")).toBeVisible();
  await expectReadable(page, 10);
  await start(page).click();
  await expect(heading(page, "Wochenrennen")).toBeVisible();
  await expect(rows(page, "Rangliste")).toHaveText([/Du6\.200/]);
  await expect(page.getByText(jona.name)).toHaveCount(0);

  const address = new URL(page.url()).pathname;
  await jona.page.goto("/wir");
  await region(jona.page, "Challenges").getByRole("listitem").filter({ hasText: "Mitmachen?" }).getByRole("link", { name: "Wochenrennen" }).click();
  await expect(rows(jona.page, "Schon dabei")).toHaveText([new RegExp(me.name)]);
  expect(await jona.page.content()).not.toContain("6.200");
  await button(jona.page, "Mitmachen", "Wochenrennen").click();
  await expect(rows(jona.page, "Rangliste")).toHaveText([/1.*Du8\.500/, new RegExp(`2.*${me.name}6\\.200`)]);
  await expect(jona.page.getByText(`2.300 Schritte vor ${me.name}`)).toBeVisible();
  await expect(button(jona.page, "Löschen", "Wochenrennen")).toHaveCount(0);

  await page.reload();
  await expect(page.getByText(`2.300 Schritte bis ${jona.name}`)).toBeVisible();
  await expectReadable(page, 8);

  await button(jona.page, "Aussteigen", "Wochenrennen").click();
  await expect(jona.page.getByText("Du machst nicht mehr mit.")).toBeVisible();
  await expect(rows(jona.page, "Schon dabei")).toHaveCount(1);
  await page.reload();
  await expect(rows(page, "Rangliste")).toHaveCount(1);

  page.once("dialog", (dialog) => dialog.accept());
  await button(page, "Löschen", "Wochenrennen").click();
  await expect(heading(page, "Challenges")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gerade läuft keine Challenge" })).toBeVisible();
  // Wer sie noch offen hat, bekommt eine Antwort statt eines Fehlers.
  await button(jona.page, "Mitmachen", "Wochenrennen").click();
  await expect(jona.page.getByRole("heading", { name: "Diese Challenge gibt es hier nicht" })).toBeVisible();
  await jona.page.goto(address);
  await expect(jona.page.getByRole("heading", { name: "Diese Challenge gibt es hier nicht" })).toBeVisible();
  await jona.page.context().close();
});

test("zusammen: Ziel für alle, und Fremde sehen nichts davon", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  await walk(page, 12_000);
  const group = await found(me, "Zu Hause", ["Schritte", "Schlafdauer"]);
  await page.goto(`/wir/challenges/neu?gruppe=${group}`);
  await page.getByRole("radio", { name: /^Zusammen/ }).check();
  await page.getByRole("radio", { name: "Schlaf" }).check();
  await expect(page.getByText("56 Std.")).toBeVisible();
  await page.getByRole("radio", { name: "Schritte" }).check();
  await start(page).click();
  await expect(heading(page, "Gemeinsamer Gipfel")).toBeVisible();
  await expect(page.getByText("von 70.000 Schritten")).toBeVisible();
  await expect(page.getByText("58.000", { exact: true })).toBeVisible();
  await expect(rows(page, "Eure Anteile")).toHaveText([/Du12\.000/]);
  await expectReadable(page, 8);

  const stranger = await browser.newContext({ baseURL });
  const outside = await stranger.newPage();
  await signIn(outside);
  await outside.goto(new URL(page.url()).pathname);
  await expect(outside.getByRole("heading", { name: "Diese Challenge gibt es hier nicht" })).toBeVisible();
  expect(await outside.content()).not.toMatch(/Zu Hause|12\.000|70\.000/);
  await stranger.close();
});

test("ohne Internet oder mit verlorener Antwort entsteht trotzdem nur eine", async ({ page, context }) => {
  const me = { page, ...(await open(page)) };
  const group = await found(me, "Einmal", ["Schritte"]);
  await page.goto(`/wir/challenges/neu?gruppe=${group}`);
  await expect(start(page)).toBeEnabled();
  await context.setOffline(true);
  await start(page).click();
  await expect(page.getByText("Keine Verbindung.")).toBeVisible();
  await context.setOffline(false);
  // Diesmal kommt sie an, aber die Antwort geht verloren.
  await page.route("**/wir/challenges/neu**", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch({ maxRedirects: 0 }).catch(() => {});
    await route.abort();
  });
  await start(page).click();
  await expect(page.getByText("Keine Verbindung.")).toBeVisible();
  await page.unrouteAll();
  await start(page).click();
  await expect(heading(page, "Wochenrennen")).toBeVisible();
  await page.goto("/wir/challenges");
  await expect(rows(page, "Laufende Challenges")).toHaveCount(1);
});

test("eine Störung der Challenges hält weder „Wir“ noch die Gruppe auf, und ohne Gruppe geht es zuerst dorthin", async ({ page, request }) => {
  const me = { page, ...(await open(page)) };
  await page.goto("/wir/challenges/neu");
  await expect(page.getByRole("heading", { name: "Zuerst eine Gruppe" })).toBeVisible();
  const group = await found(me, "Trotzdem", ["Schritte"]);
  await setBroken(request, me.email, "rpc/my_challenges");
  await page.goto("/wir");
  await expect(region(page, "Challenges").getByText("Gerade nicht erreichbar")).toBeVisible();
  await expect(region(page, "Gruppen").getByText("Trotzdem")).toBeVisible();
  await page.goto(`/wir/gruppe/${group}`);
  await expect(heading(page, "Trotzdem")).toBeVisible();
  await page.goto("/wir/challenges");
  await expect(page.getByRole("heading", { name: "Die Challenges sind gerade nicht erreichbar" })).toBeVisible();
  await setBroken(request, me.email, false);
});
