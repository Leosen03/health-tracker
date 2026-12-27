import { type Page, expect, test } from "@playwright/test";
import { befriend, button, found, join, open, other, region } from "../support/freunde";
import { expectReadable, setBroken, signIn } from "../support/konto";

const symbol = (page: Page, name: string) => page.getByRole("banner").getByRole("link", { name, exact: true });
const ONE = "Freunde, eine offene Anfrage oder Einladung";
const group = (page: Page, name: string) => page.getByRole("list", { name: "Gruppen" }).getByRole("link", { name: new RegExp(name) });

test("ohne Freunde steht unter „Wir“ gleich die Suche, und alles Übrige geht wie bisher", async ({ page }) => {
  await signIn(page);
  await page.goto("/wir");
  await expect(page.getByRole("textbox", { name: "Benutzername" })).toBeVisible();
  await expect(symbol(page, "Freunde")).toBeVisible();
  await expect(page.getByRole("link", { name: /Gruppe erstellen/ })).toHaveCount(0);
  for (const [path, title] of [["/", "Heute"], ["/trends", "Trends"], ["/trends/schlaf", "Schlaf"], ["/eintragen", "Eintragen"], ["/konto", "Konto"]] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(symbol(page, "Freunde")).toBeVisible();
  }
  // Die alten Freigaben gibt es nicht mehr.
  await expect(page.getByRole("link", { name: "Freigaben" })).toHaveCount(0);
  for (const path of ["/konto/freigaben", "/wir/freigaben", "/wir/vergleich"]) expect((await page.goto(path))!.status()).toBe(404);
});

test("die erste Zusage unter „Wir“ wird bestätigt, obwohl dort danach etwas anderes steht", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await jona.page.getByRole("searchbox", { name: "Benutzername" }).fill(me.name);
  await button(jona.page, "Anfragen", me.name).click();
  await expect(region(jona.page, "Von dir angefragt")).toBeVisible();
  await page.goto("/wir");
  await expect(button(page, "Annehmen", jona.name)).toBeEnabled(); // Gesperrte Knöpfe nehmen keinen Fokus an.
  await button(page, "Annehmen", jona.name).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: /Gruppe erstellen/ })).toBeVisible();
  await expect(page.locator(":focus")).toHaveText(`Du und ${jona.name} seid jetzt Freunde.`);
  await page.reload();
  await expect(page.getByRole("link", { name: /1 Freund/ })).toBeVisible();
  await expect(page.getByText("seid jetzt Freunde")).toHaveCount(0);
  await jona.page.context().close();
});

test("der Punkt zeigt Anfragen und Einladungen und verschwindet mit der Antwort", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await page.goto("/trends");
  await expect(symbol(page, "Freunde")).toBeVisible();
  await jona.page.getByRole("searchbox", { name: "Benutzername" }).fill(me.name);
  await button(jona.page, "Anfragen", me.name).click();
  await expect(region(jona.page, "Von dir angefragt")).toBeVisible();
  await expect(symbol(jona.page, "Freunde")).toBeVisible(); // Eigene Anfragen warten nicht auf einen selbst.
  // Beim Zurückkehren in die App fragt sie nach.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await symbol(page, ONE).click();
  await expect(page).toHaveURL(/\/wir\/freunde$/);
  await button(page, "Annehmen", jona.name).click();
  await expect(symbol(page, "Freunde")).toBeVisible();

  const id = await found(jona, "Lauftreff", ["Schritte"], [me]);
  await page.goto("/wir/freunde");
  await expect(symbol(page, ONE)).toBeVisible();
  await region(page, "Einladungen").getByRole("link", { name: /Lauftreff/ }).click();
  await page.getByRole("button", { name: "Beitreten und teilen" }).click();
  await expect(page).toHaveURL(new RegExp(`/wir/gruppe/${id}$`));
  await expect(symbol(page, "Freunde")).toBeVisible();
  await jona.page.context().close();
});

test("der Punkt kommt auch, wenn man weitergeht, bevor die Antwort da ist, und nach dem Abmelden gleich für das nächste Konto", async ({ page, browser, baseURL }) => {
  const [first, second] = [await other(browser, baseURL), await other(browser, baseURL)];
  const jona = await other(browser, baseURL);
  for (const { name } of [first, second]) {
    await jona.page.getByRole("searchbox", { name: "Benutzername" }).fill(name);
    await button(jona.page, "Anfragen", name).click();
    await expect(region(jona.page, "Von dir angefragt").getByText(name)).toBeVisible();
  }
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await signIn(page, first.email);
  await page.route("**/wir/freunde/offen", async (route) => { await held; await route.continue().catch(() => {}); }, { times: 1 });
  const asked = page.waitForRequest("**/wir/freunde/offen");
  await page.goto("/");
  await asked;
  await page.getByRole("link", { name: "Trends", exact: true }).first().click();
  await expect(page).toHaveURL(/\/trends$/);
  release();
  await expect(symbol(page, ONE)).toBeVisible();

  // Ohne neu zu laden meldet sich gleich danach jemand anderes an.
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/anmelden$/);
  await page.getByLabel("E-Mail").fill(second.email);
  await page.getByLabel("Passwort").fill("richtiges-passwort");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
  await expect(symbol(page, ONE)).toBeVisible();
  for (const one of [first, second, jona]) await one.page.context().close();
});

test("eine überholte Antwort ändert den Punkt nicht mehr", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await jona.page.getByRole("searchbox", { name: "Benutzername" }).fill(me.name);
  await button(jona.page, "Anfragen", me.name).click();
  await expect(region(jona.page, "Von dir angefragt")).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let late = () => {};
  const delivered = new Promise<void>((resolve) => { late = resolve; });
  // Die erste Antwort kennt die Anfrage noch als offen und kommt erst nach der zweiten an.
  await page.route("**/wir/freunde/offen", async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
    late();
  }, { times: 1 });
  const first = page.waitForRequest("**/wir/freunde/offen");
  await page.goto("/wir/freunde");
  await first;
  await expect(button(page, "Annehmen", jona.name)).toBeVisible();
  const second = page.waitForResponse("**/wir/freunde/offen");
  await button(page, "Annehmen", jona.name).click();
  expect(await (await second).json()).toEqual({ open: 0 });
  release();
  await delivered;
  await page.waitForTimeout(300); // Der Punkt darf auch kurz danach nicht erscheinen.
  await expect(symbol(page, "Freunde")).toBeVisible();
  await jona.page.context().close();
});

test("ist die Einladung inzwischen zurückgezogen, verschwindet mit der Meldung auch der Punkt", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await befriend(jona, me);
  const id = await found(jona, "Lauftreff", ["Schritte"], [me]);
  await page.goto(`/wir/einladung/${id}`);
  await expect(symbol(page, ONE)).toBeVisible();
  await button(jona.page, "Zurückziehen", me.name).click();
  await expect(button(jona.page, "Einladen", me.name)).toBeVisible();
  await page.getByRole("button", { name: "Beitreten und teilen" }).click();
  await expect(symbol(page, "Freunde")).toBeVisible();
  await jona.page.context().close();
});

test("eine Störung beim Punkt stört die Seite nicht, und nach dem Abmelden bleibt er nicht stehen", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await jona.page.getByRole("searchbox", { name: "Benutzername" }).fill(me.name);
  await button(jona.page, "Anfragen", me.name).click();
  await expect(region(jona.page, "Von dir angefragt")).toBeVisible();
  await page.goto("/konto");
  await expect(symbol(page, ONE)).toBeVisible();
  await setBroken(page.request, me.email, "daten");
  const failed = page.waitForResponse("**/wir/freunde/offen");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  expect((await failed).status()).toBe(503);
  await expect(symbol(page, ONE)).toBeVisible();
  await setBroken(page.request, me.email, false);
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/anmelden$/);
  expect((await page.request.get("/wir/freunde/offen", { maxRedirects: 0 })).status()).toBe(307);
  await signIn(page);
  await expect(symbol(page, "Freunde")).toBeVisible();
  await jona.page.context().close();
});

test("vier Personen: Gruppe voll, alle vier stehen unter „Wir“ und in der Gruppe", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const me = { page, ...(await open(page)) };
  const guests = await Promise.all([other(browser, baseURL), other(browser, baseURL), other(browser, baseURL)]);
  for (const guest of guests) await befriend(me, guest);
  const id = await found(me, "Zu viert", ["Schritte", "Gym"], guests);
  await expect(page.getByText("Alle vier Plätze sind belegt.").first()).toBeVisible();
  for (const guest of guests) await join(guest, id);
  await page.goto("/wir");
  await expect(group(page, "Zu viert")).toContainText(guests[2]!.name);
  await expect(group(page, "Zu viert").locator("svg circle[fill^='#']")).toHaveCount(4);
  await expectReadable(page, 8);
  await page.goto("/wir");
  await group(page, "Zu viert").click();
  await expect(page.getByRole("list", { name: "Mitglieder" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("list", { name: "Schritte", exact: true }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "Freunde einladen" })).toHaveCount(0);
  for (const guest of guests) await guest.page.context().close();
});

test("frisch geöffnet lädt „Wir“ nicht noch einmal nach", async ({ page }) => {
  await signIn(page);
  const again: string[] = [];
  // Links laden ihre Ziele in Teilen vor, das ist kein Nachladen. Der letzte solche Aufruf kann noch von der vorigen Seite kommen.
  page.on("request", (request) => { if (new URL(request.url()).pathname === "/wir" && !request.isNavigationRequest() && !request.headers()["next-router-prefetch"]) again.push(request.url()); });
  await page.goto("/wir", { waitUntil: "networkidle" });
  await expect(page.getByRole("textbox", { name: "Benutzername" })).toBeVisible();
  expect(again).toEqual([]);
});
