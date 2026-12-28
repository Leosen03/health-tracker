import { type Page, expect, test } from "@playwright/test";
import { befriend, found, join, open, other } from "../support/freunde";
import { createKey, expectReadable, problem, send, setBroken, signIn } from "../support/konto";

const PASSWORD = "richtiges-passwort";
const FAILED = "Das hat nicht geklappt. Versuch es später noch einmal.";
const password = (page: Page) => page.getByLabel("Bestätige mit deinem Passwort");
const confirm = (page: Page) => page.getByRole("button", { name: "Konto endgültig löschen" });
const done = (page: Page) => page.getByText("Dein Konto und alle deine Daten sind gelöscht.");

const session = async (page: Page) => (await page.context().cookies()).filter(({ name }) => name.startsWith("sb-"));
/** Kennung des angemeldeten Kontos. Sie steht im Cookie der Anmeldung, das auf mehrere Teile verteilt sein kann. */
async function personOf(page: Page) {
  const text = (await session(page)).sort((a, b) => a.name.localeCompare(b.name)).map(({ value }) => value).join("");
  return JSON.parse(Buffer.from(text.replace(/^base64-/, ""), "base64url").toString()).user.id as string;
}

/** Unterbindet, was Seiten im Hintergrund vorladen. Auch diese Antworten setzen Cookies, und wann sie ankommen, ist Zufall. */
const blockPreloading = (page: Page) => page.route("**/*", (route) => (route.request().headers().rsc && route.request().method() === "GET" ? route.abort() : route.continue()));

async function remove(page: Page) {
  await page.goto("/konto/entfernen");
  await password(page).fill(PASSWORD);
  await confirm(page).click();
  await expect(done(page)).toBeVisible();
}

test("mit falschem Passwort bleibt alles, mit richtigem ist das Konto überall weg", async ({ page, browser, baseURL, request }) => {
  const email = await signIn(page);
  const key = await createKey(page);
  expect((await send(request, key)).status()).toBe(200);
  const second = await (await browser.newContext({ baseURL })).newPage();
  await signIn(second, email);
  const stranger = await (await browser.newContext({ baseURL })).newPage();
  await signIn(stranger);
  const strangerKey = await createKey(stranger);

  await page.getByRole("link", { name: "Konto löschen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Konto löschen" })).toBeVisible();
  await password(page).fill("falsches-passwort");
  await confirm(page).click();
  await expect(problem(page)).toHaveText("Das Passwort stimmt nicht.");
  expect((await send(request, key)).status()).toBe(200);

  // Auf diesem Gerät liegt auch noch ein Training, das jemand anderes ohne Internet beendet hat.
  await page.evaluate((person) => {
    localStorage.setItem(`training-start:${person}`, "angefangen");
    localStorage.setItem("training-wartet:jemand-anderes", "fertig");
  }, await personOf(page));
  await password(page).fill(PASSWORD);
  await confirm(page).click();
  await expect(done(page)).toBeFocused();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage))).toEqual(["training-wartet:jemand-anderes"]);
  expect(await session(page)).toEqual([]);

  // Schlüssel, dieses Gerät, das andere Gerät und das alte Passwort gelten nicht mehr.
  expect((await send(request, key)).status()).toBe(401);
  for (const device of [page, second]) {
    await device.goto("/konto");
    await expect(device).toHaveURL("/anmelden");
  }
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByText("E-Mail oder Passwort stimmt nicht.")).toBeVisible();

  expect((await send(request, strangerKey)).status()).toBe(200);
  await stranger.reload();
  await expect(stranger.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
  await second.context().close();
  await stranger.context().close();
});

test("Freunde und Gruppe: Die gelöschte Person verschwindet, die Gruppe bleibt den anderen", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await befriend(me, jona);
  const id = await found(me, "Lauftreff", ["Schritte"], [jona]);
  await join(jona, id);
  await expect(jona.page.getByText(me.name).first()).toBeVisible();
  await remove(page);
  await jona.page.goto(`/wir/gruppe/${id}`);
  await expect(jona.page.getByRole("heading", { level: 1, name: "Lauftreff" })).toBeVisible();
  await expect(jona.page.getByText(me.name)).toHaveCount(0);
  await jona.page.goto("/wir/freunde");
  await expect(jona.page.getByText(me.name)).toHaveCount(0);
  await jona.page.context().close();
});

test("auch ohne Einwilligung lässt sich das Konto löschen", async ({ page }) => {
  await page.goto("/anmelden");
  await page.getByLabel("E-Mail").fill(`neu-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Passwort").fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await page.getByRole("link", { name: "Konto löschen" }).click();
  await password(page).fill(PASSWORD);
  await confirm(page).click();
  await expect(done(page)).toBeVisible();
});

for (const broken of [true, "daten"] as const) test(`Störung wird erklärt, und es ist noch alles da: ${broken}`, async ({ page, request }) => {
  const email = await signIn(page);
  const key = await createKey(page);
  await page.goto("/konto/entfernen");
  await setBroken(request, email, broken);
  await password(page).fill(PASSWORD);
  await confirm(page).click();
  await expect(problem(page)).toHaveText(FAILED);
  expect((await send(request, key)).status()).toBe(200);
  await setBroken(request, email, false);
  await page.goto("/konto");
  await expect(page.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
});

test("ohne Internet bleibt die Seite stehen und erklärt es", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/konto/entfernen");
  await context.setOffline(true);
  await password(page).fill(PASSWORD);
  await confirm(page).click();
  await expect(problem(page)).toHaveText(/^Keine Verbindung\. Versuch es noch einmal\./);
});

test("in zwei Fenstern gelöscht: Das zweite führt zur Anmeldung", async ({ page, context }) => {
  await signIn(page);
  const twin = await context.newPage();
  await twin.goto("/konto/entfernen");
  await remove(page);
  await password(twin).fill(PASSWORD);
  await confirm(twin).click();
  await expect(twin).toHaveURL(/\/anmelden/);
});

test("ist inzwischen jemand anderes angemeldet, wird dessen Konto nicht gelöscht", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/konto/entfernen");
  await context.clearCookies();
  const twin = await context.newPage();
  await signIn(twin);
  await password(page).fill(PASSWORD);
  await confirm(page).click();
  await expect(problem(page)).toHaveText("Hier ist inzwischen ein anderes Konto angemeldet. Lade die Seite neu.");
  await twin.reload();
  await expect(twin.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
});

test("auch wenn die Anmeldung gerade erneuert wird, bleibt danach keine übrig", async ({ page }) => {
  // Hier zählt nur die Anfrage zum Löschen selbst. Was im Hintergrund vorgeladen wird, erneuert auch und prüft der nächste Test.
  await blockPreloading(page);
  await signIn(page, `kurz-${crypto.randomUUID()}@example.test`);
  await remove(page);
  expect(await session(page)).toEqual([]);
});

test("kommt eine alte Anmeldung nach dem Löschen zurück, gilt sie nicht mehr", async ({ page, context }) => {
  await blockPreloading(page);
  await signIn(page, `signiert-${crypto.randomUUID()}@example.test`);
  const old = await session(page);
  expect(old).not.toEqual([]);
  await remove(page);
  // So wirkt eine Anfrage im Hintergrund, die vor dem Löschen begann und deren Antwort erst jetzt ankommt.
  for (const path of ["/", "/anmelden", "/konto"]) {
    await context.addCookies(old);
    await page.goto(path);
    await expect(page).toHaveURL("/anmelden");
    expect(await session(page)).toEqual([]);
  }
  // Ein anderes Konto kann sich danach ganz normal anmelden, auch wenn die alte Anmeldung noch da liegt.
  await page.goto("/anmelden");
  await expect(done(page)).toBeFocused(); // Der Hinweis holt sich den Fokus. Vorher landet Getipptes daneben.
  await context.addCookies(old);
  await page.getByLabel("E-Mail").fill(`signiert-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Passwort").fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
  await page.goto("/konto");
  await expect(page.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
});

test("ohne gelöschtes Konto behauptet die Anmeldeseite nichts", async ({ page }) => {
  await page.goto("/anmelden?konto=geloescht");
  await expect(page.getByRole("heading", { level: 1, name: "Anmelden" })).toBeVisible();
  await expect(done(page)).toHaveCount(0);
});

test("nach dem Löschen zeigt die Zurück-Taste nichts Altes", async ({ page }) => {
  await signIn(page);
  await createKey(page);
  await page.getByRole("link", { name: "Konto löschen" }).click();
  await password(page).fill(PASSWORD);
  await confirm(page).click();
  await expect(done(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/anmelden/);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar und passt auf schmale Handys: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(page);
    await page.goto("/konto/entfernen");
    await password(page).fill("falsch");
    await confirm(page).click();
    await expect(problem(page)).toBeVisible();
    await expectReadable(page, 10);
  });
}
