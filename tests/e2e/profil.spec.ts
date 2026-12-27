import { randomUUID } from "node:crypto";
import { type Page, expect, test } from "@playwright/test";
import { expectReadable, problem, setBroken, signIn } from "../support/konto";

const PATH = "/konto/profil";
/** Namen gibt es nur einmal, und alle Tests teilen sich eine Datenbank. */
const newName = () => `n_${randomUUID().slice(0, 13).replace("-", "")}`;
const field = (page: Page) => page.getByRole("textbox", { name: "Benutzername" });
const save = (page: Page) => page.getByRole("button", { name: "Speichern" }).click();
const profiles = async (page: Page) => ((await (await page.request.get("/konto/export")).json()).daten.profiles as { username: string }[]).map(({ username }) => username);

async function choose(page: Page, name = newName()) {
  await page.goto(PATH);
  await field(page).fill(name);
  await save(page);
  await expect(page.getByRole("status")).toHaveText(`Gespeichert. Du heißt jetzt ${name}.`);
  return name;
}

test("unter „Konto“ wählen und ändern, der Download enthält den Namen", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Profil" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
  await expect(page.getByText("ist für alle in dieser App zu finden")).toBeVisible();
  const [first, second] = [newName(), newName()];
  await field(page).fill(` ${first.toUpperCase()} `);
  await save(page);
  await expect(page.getByRole("status")).toHaveText(`Gespeichert. Du heißt jetzt ${first}.`);
  await expect(field(page)).toHaveValue(first);
  await field(page).fill(second);
  await field(page).press("Enter");
  await expect(page.getByRole("status")).toHaveText(`Gespeichert. Du heißt jetzt ${second}.`);
  await page.reload();
  await expect(field(page)).toHaveValue(second);
  expect(await profiles(page)).toEqual([second]);
});

test("unter „Wir“ fragt die App nach dem Namen, danach nicht mehr", async ({ page }) => {
  await signIn(page);
  await page.goto("/wir");
  await page.getByRole("link", { name: "Freunde" }).click();
  await expect(page.getByText("brauchst du zuerst einen Benutzernamen")).toBeVisible();
  const name = newName();
  await field(page).fill(name);
  await save(page);
  await expect(page.getByRole("status").first()).toHaveText(`Du heißt jetzt ${name}.`);
  await expect(page.locator(":focus")).toContainText(`Du heißt jetzt ${name}.`);
  await expect(field(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name })).toHaveAttribute("href", PATH);
  await expect(field(page)).toHaveCount(0);
  await expect(page.getByText("Du heißt jetzt")).toHaveCount(0);
});

test("vergebene und ungültige Namen: Meldung am Feld, das Getippte bleibt stehen", async ({ page, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signIn(other);
  const taken = await choose(other);
  await other.context().close();

  await signIn(page);
  await page.goto(PATH);
  await field(page).fill(taken);
  await save(page);
  await expect(problem(page)).toHaveText("Diesen Namen gibt es schon. Wähle einen anderen.");
  await expect(field(page)).toHaveValue(taken);
  await expect(field(page)).toHaveAttribute("aria-invalid", "true");
  await field(page).fill("Jörg M.");
  await save(page);
  await expect(problem(page)).toHaveText("Nimm 3 bis 20 Zeichen: a bis z, Ziffern und Unterstrich.");
  expect(await profiles(page)).toEqual([]);
  await choose(page);
  await expect(problem(page)).toHaveCount(0);
});

test("ohne Internet und bei verlorener Antwort bleibt nichts unklar", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/wir/freunde");
  const name = newName();
  await field(page).fill(name);
  await context.setOffline(true);
  await save(page);
  await expect(problem(page)).toContainText("Keine Verbindung.");
  await expect(field(page)).toHaveValue(name);
  await context.setOffline(false);
  expect(await profiles(page)).toEqual([]);

  let lost = 0;
  await page.route("**/wir/freunde", async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await route.fetch(); // Der Server speichert noch, aber die App erfährt es nicht.
    await route.abort();
  });
  await save(page);
  await expect(page.getByRole("status").first()).toHaveText(`Du heißt jetzt ${name}.`);
  expect(await profiles(page)).toEqual([name]);
});

test("doppeltes Tippen speichert einmal", async ({ page }) => {
  await signIn(page);
  await page.goto(PATH);
  const name = newName();
  await field(page).fill(name);
  await page.getByRole("button", { name: "Speichern" }).dblclick();
  await expect(page.getByRole("status")).toHaveText(`Gespeichert. Du heißt jetzt ${name}.`);
  await expect(problem(page)).toHaveCount(0);
  expect(await profiles(page)).toEqual([name]);
});

test("Störung der Datenbank: Speichern wird erklärt, das Konto bleibt erreichbar", async ({ page, request }) => {
  const email = await signIn(page);
  await page.goto(PATH);
  await field(page).fill(newName());
  await setBroken(request, email, "daten");
  await save(page);
  // Die Seite selbst kann ihre Daten jetzt auch nicht neu laden.
  await expect(page.getByRole("heading", { name: "Gerade nicht erreichbar" }).or(problem(page))).toBeVisible({ timeout: 12_000 });
  await page.goto("/konto");
  await expect(page.getByRole("link", { name: "Profil" })).toBeVisible();
  await setBroken(request, email, false);
  await choose(page);
});

test("„Alle Daten löschen“ entfernt das Profil, der Name ist danach frei", async ({ page, browser, baseURL }) => {
  await signIn(page);
  const name = await choose(page);
  await page.goto("/konto/loeschen");
  await expect(page.getByRole("listitem").filter({ hasText: "Benutzernamen" })).toBeVisible();
  await page.getByLabel(/Tippe zur Bestätigung/).fill("löschen");
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByRole("status")).toHaveText("Alle deine Daten sind gelöscht.");
  expect(await profiles(page)).toEqual([]);
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signIn(other);
  await choose(other, name);
  await other.context().close();
});

test("ohne Anmeldung führen beide Seiten zur Anmeldung", async ({ page }) => {
  for (const path of [PATH, "/wir/freunde"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/anmelden$/);
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar auf kleinen Bildschirmen und mit größter Schrift: ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await choose(page);
    if (process.env.BILD) await page.screenshot({ path: `${process.env.BILD}/profil-${info.project.name}-${colorScheme}.png`, fullPage: true });
    await page.setViewportSize({ width: 320, height: 568 });
    await expectReadable(page, 6);
  });
}
