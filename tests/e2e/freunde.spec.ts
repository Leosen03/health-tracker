import { randomUUID } from "node:crypto";
import { type Browser, type Page, expect, test } from "@playwright/test";
import { expectReadable, problem, setBroken, signIn } from "../support/konto";

const PATH = "/wir/freunde";
const region = (page: Page, name: string) => page.getByRole("region", { name });
const incoming = (page: Page) => region(page, "Anfragen an dich");
const finder = (page: Page) => region(page, "Freunde finden");
const friends = (page: Page) => region(page, "Deine Freunde");
const outgoing = (page: Page) => region(page, "Von dir angefragt");
const button = (page: Page, label: string, name: string) => page.getByRole("button", { name: `${label}: ${name}`, exact: true });
const search = (page: Page, text: string) => finder(page).getByRole("searchbox", { name: "Benutzername" }).fill(text);
type Friendship = { status: string; username: string };
const friendships = async (page: Page) => ((await (await page.request.get("/konto/export")).json()).daten.friendships as Friendship[]).map(({ status, username }) => `${status} ${username}`);

/** Meldet an und wählt einen Namen. Namen gibt es nur einmal, und alle Tests teilen sich eine Datenbank. */
async function open(page: Page, name = `f_${randomUUID().replaceAll("-", "").slice(0, 12)}`) {
  const email = await signIn(page);
  await page.goto(PATH);
  await page.getByRole("textbox", { name: "Benutzername" }).fill(name);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(friends(page)).toBeVisible();
  return { name, email };
}

async function other(browser: Browser, baseURL: string | undefined) {
  const page = await (await browser.newContext({ baseURL })).newPage();
  return { page, ...(await open(page)) };
}

/** Fragt über die Suche an. */
async function ask(page: Page, name: string) {
  await search(page, name);
  await button(page, "Anfragen", name).click();
  await expect(outgoing(page).getByText(name)).toBeVisible();
}

test("suchen, anfragen und annehmen: erst mit der Zusage sind beide Freunde", async ({ page, browser, baseURL }) => {
  const me = await open(page);
  const jona = await other(browser, baseURL);
  await expect(friends(page).getByText("Noch keine Freunde")).toBeVisible();
  // Zwei Zeichen reichen nicht. Großbuchstaben und Leerzeichen stören nicht.
  await search(page, jona.name.slice(0, 2));
  await expect(finder(page).getByRole("listitem")).toHaveCount(0);
  await search(page, ` ${jona.name.slice(0, 10).toUpperCase()}`);
  await expect(finder(page).getByRole("listitem")).toHaveText([new RegExp(jona.name)]);
  await expect(finder(page).getByRole("status")).toHaveText("1 Treffer");
  await button(page, "Anfragen", jona.name).click();
  await expect(finder(page).getByRole("status").getByText("Deine Anfrage ist gesendet.")).toBeVisible();
  await expect(finder(page).getByRole("listitem")).toContainText("Angefragt");
  await expect(outgoing(page).getByText(jona.name)).toBeVisible();
  await expect(friends(page).getByText("Noch keine Freunde")).toBeVisible();
  expect(await friendships(page)).toEqual([`outgoing ${jona.name}`]);

  await jona.page.reload();
  await expect(friends(jona.page).getByText("Noch keine Freunde")).toBeVisible();
  await button(jona.page, "Annehmen", me.name).click();
  await expect(jona.page.getByText("Ihr seid jetzt Freunde.")).toBeVisible();
  await expect(friends(jona.page).getByText(me.name)).toBeVisible();
  await expect(button(jona.page, "Annehmen", me.name)).toHaveCount(0);
  await expect(jona.page.locator(":focus")).toContainText("Ihr seid jetzt Freunde."); // Der Knopf ist weg, der Fokus nicht.

  await page.reload();
  await expect(friends(page).getByText(jona.name)).toBeVisible();
  await expect(outgoing(page)).toHaveCount(0);
  expect(await friendships(page)).toEqual([`friends ${jona.name}`]);
  await search(page, jona.name);
  await expect(finder(page).getByRole("listitem")).toContainText("Ihr seid Freunde");
  await expect(button(page, "Anfragen", jona.name)).toHaveCount(0);
  await jona.page.context().close();
});

test("ablehnen, zurückziehen und entfernen", async ({ page, browser, baseURL }) => {
  const me = await open(page);
  const jona = await other(browser, baseURL);
  await ask(page, jona.name);
  await button(page, "Zurückziehen", jona.name).click();
  await expect(page.getByText("Deine Anfrage ist zurückgezogen.")).toBeVisible();
  expect(await friendships(jona.page)).toEqual([]);

  await ask(page, jona.name);
  await jona.page.reload();
  await button(jona.page, "Ablehnen", me.name).click();
  await expect(jona.page.getByText("Die Anfrage ist abgelehnt.")).toBeVisible();
  expect(await friendships(page)).toEqual([]);

  await page.reload();
  await ask(page, jona.name);
  await jona.page.reload();
  await button(jona.page, "Annehmen", me.name).click();
  await expect(friends(jona.page).getByText(me.name)).toBeVisible();
  await page.reload();
  page.once("dialog", (dialog) => dialog.dismiss());
  await button(page, "Entfernen", jona.name).click();
  await expect(friends(page).getByText(jona.name)).toBeVisible();
  expect(await friendships(page)).toEqual([`friends ${jona.name}`]);
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toContain(jona.name);
    return dialog.accept();
  });
  await button(page, "Entfernen", jona.name).click();
  await expect(page.getByText("Ihr seid keine Freunde mehr.")).toBeVisible();
  await expect(friends(page).getByText("Noch keine Freunde")).toBeVisible();
  expect(await friendships(jona.page)).toEqual([]);
  await jona.page.context().close();
});

test("fragen beide gleichzeitig, ist das eine Freundschaft", async ({ page, browser, baseURL }) => {
  const me = await open(page);
  const jona = await other(browser, baseURL);
  await search(page, jona.name);
  await search(jona.page, me.name);
  await expect(button(page, "Anfragen", jona.name)).toBeVisible();
  await expect(button(jona.page, "Anfragen", me.name)).toBeVisible();
  await Promise.all([button(page, "Anfragen", jona.name).click(), button(jona.page, "Anfragen", me.name).click()]);
  await expect.poll(() => friendships(page)).toEqual([`friends ${jona.name}`]);
  await expect.poll(() => friendships(jona.page)).toEqual([`friends ${me.name}`]);
  await jona.page.context().close();
});

test("eine inzwischen zurückgezogene Anfrage lässt sich nicht mehr annehmen", async ({ page, browser, baseURL }) => {
  const me = await open(page);
  const jona = await other(browser, baseURL);
  await ask(page, jona.name);
  await jona.page.reload();
  await expect(button(jona.page, "Annehmen", me.name)).toBeVisible();
  await button(page, "Zurückziehen", jona.name).click();
  await expect(page.getByText("Deine Anfrage ist zurückgezogen.")).toBeVisible();
  await button(jona.page, "Annehmen", me.name).click();
  await expect(problem(jona.page)).toHaveText("Diese Anfrage gibt es nicht mehr. Unten steht der aktuelle Stand.");
  await expect(incoming(jona.page).getByRole("listitem")).toHaveCount(0);
  expect(await friendships(jona.page)).toEqual([]);
  await jona.page.context().close();
});

test("das Bild sehen Freunde und Angefragte, in der Suche fehlt es", async ({ page, browser, baseURL }) => {
  const me = await open(page);
  const jona = await other(browser, baseURL);
  await page.goto("/konto/profil");
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [300, 300];
    canvas.getContext("2d")!.fillRect(0, 0, 300, 300);
    return canvas.toDataURL("image/jpeg").split(",")[1]!;
  });
  await page.locator("input[type=file]").setInputFiles({ name: "bild.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") });
  await expect(page.getByText("Dein Bild ist gespeichert.")).toBeVisible();
  const { picture } = (await (await page.request.get("/konto/export")).json()).daten.profiles[0] as { picture: string };
  const address = `/konto/profil/bild/${picture}`;

  await search(jona.page, me.name);
  await expect(finder(jona.page).getByRole("listitem")).toContainText(me.name);
  expect(await jona.page.content()).not.toContain(picture);
  expect((await jona.page.request.get(address)).status()).toBe(404);

  await page.goto(PATH);
  await ask(page, jona.name);
  await jona.page.reload();
  await expect(incoming(jona.page).locator(`[style*="${picture}"]`)).toBeVisible();
  expect((await jona.page.request.get(address)).status()).toBe(200);
  await button(jona.page, "Ablehnen", me.name).click();
  await expect(jona.page.getByText("Die Anfrage ist abgelehnt.")).toBeVisible();
  expect((await jona.page.request.get(address)).status()).toBe(404);
  await jona.page.context().close();
});

test("ohne Internet und bei verlorener Antwort bleibt nichts unklar", async ({ page, context, browser, baseURL }) => {
  await open(page);
  const jona = await other(browser, baseURL);
  await search(page, jona.name);
  await expect(button(page, "Anfragen", jona.name)).toBeVisible();
  await context.setOffline(true);
  await button(page, "Anfragen", jona.name).click();
  await expect(problem(page)).toContainText("Keine Verbindung.");
  await search(page, jona.name.slice(0, 8));
  await expect(finder(page).getByText("Die Suche geht wieder, sobald du Netz hast.")).toBeVisible();
  await context.setOffline(false);
  expect(await friendships(page)).toEqual([]);

  await search(page, jona.name);
  await expect(button(page, "Anfragen", jona.name)).toBeVisible();
  let lost = 0;
  await page.route(`**${PATH}`, async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await route.fetch(); // Der Server speichert noch, aber die App erfährt es nicht.
    await route.abort();
  });
  await button(page, "Anfragen", jona.name).click();
  await expect(problem(page)).toContainText("Keine Verbindung.");
  await expect(outgoing(page).getByText(jona.name)).toBeVisible();
  expect(await friendships(page)).toEqual([`outgoing ${jona.name}`]);
  await jona.page.context().close();
});

test("Störung: Suche und Anfrage melden sich, danach geht es weiter", async ({ page, browser, baseURL }) => {
  const { email } = await open(page);
  const jona = await other(browser, baseURL);
  await search(page, jona.name);
  await expect(button(page, "Anfragen", jona.name)).toBeVisible();
  await setBroken(page.request, email, "daten");
  await search(page, jona.name.slice(0, 9));
  await expect(finder(page).getByText("Die Suche antwortet gerade nicht.")).toBeVisible({ timeout: 12_000 });
  await setBroken(page.request, email, false);
  await search(page, jona.name);
  await button(page, "Anfragen", jona.name).click();
  await expect(outgoing(page).getByText(jona.name)).toBeVisible();
  await jona.page.context().close();
});

test("niemand gefunden und ungültige Zeichen werden erklärt", async ({ page }) => {
  await open(page);
  await search(page, "gibt_es_nicht_xyz");
  await expect(finder(page).getByText("Niemand gefunden, dessen Name mit „gibt_es_nicht_xyz“ beginnt.")).toBeVisible();
  await search(page, "jörg m");
  await expect(problem(page)).toContainText("a bis z, Ziffern und Unterstrich");
  await expect(finder(page).getByText("Niemand gefunden")).toHaveCount(0);
});

test("doppeltes Tippen fragt einmal", async ({ page, browser, baseURL }) => {
  await open(page);
  const jona = await other(browser, baseURL);
  await search(page, jona.name);
  await button(page, "Anfragen", jona.name).dblclick();
  await expect(outgoing(page).getByText(jona.name)).toBeVisible();
  await expect(problem(page)).toHaveCount(0);
  expect(await friendships(page)).toEqual([`outgoing ${jona.name}`]);
  await jona.page.context().close();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar auf kleinen Bildschirmen und mit größter Schrift: ${colorScheme}`, async ({ page, browser, baseURL }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    // Ein Name mit voller Länge und ohne Stelle zum Umbrechen.
    const me = await open(page, `www${randomUUID().replaceAll("-", "").slice(0, 17)}`);
    const [first, second, third] = [await other(browser, baseURL), await other(browser, baseURL), await other(browser, baseURL)];
    await ask(first.page, me.name);
    await ask(second.page, me.name);
    await page.reload();
    await button(page, "Annehmen", first.name).click();
    await expect(friends(page).getByText(first.name)).toBeVisible();
    await ask(page, third.name);
    for (const { page: opened } of [first, second, third]) await opened.context().close();
    await expect(incoming(page).getByText(second.name)).toBeVisible();
    await expectReadable(page, 20);
  });
}
