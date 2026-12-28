import { randomUUID } from "node:crypto";
import { type Browser, type Page, expect, test } from "@playwright/test";
import { agree, expectReadable, problem, setBroken, signIn } from "../support/konto";

const PASSWORD = "richtiges-passwort";
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const linkField = (page: Page) => page.getByLabel("Link mit deinem neuen Code");

/** Erstellt mit einem eigenen Konto einen Code. */
async function invite(browser: Browser, baseURL: string | undefined) {
  const page = await (await browser.newContext({ baseURL })).newPage();
  const email = await signIn(page, `einladend-${randomUUID()}@example.test`);
  await page.getByRole("link", { name: "Jemanden einladen" }).click();
  await page.getByRole("button", { name: "Code erstellen" }).click();
  await expect(linkField(page)).toHaveValue(/\/registrieren#([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/);
  return { page, email, link: await linkField(page).inputValue() };
}

async function fill(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
}

/** Meldet ein Konto an, das noch nicht zugestimmt hat, wie die beiden vorhandenen. */
async function signInNew(page: Page) {
  const email = `neu-${randomUUID()}@example.test`;
  await page.goto("/anmelden");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(heading(page, "Deine Einwilligung")).toBeVisible();
  return email;
}

test("einladen, registrieren, zustimmen: danach geht die App, und der Code ist verbraucht", async ({ page, browser, baseURL }) => {
  const host = await invite(browser, baseURL);
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url(), request.headers().referer ?? ""));
  await page.goto(host.link);
  await expect(page.getByLabel("Einladungscode")).toHaveValue(host.link.split("#")[1]!);
  const email = `gast-${randomUUID()}@example.test`;
  await fill(page, email);
  await expect(heading(page, "Deine Einwilligung")).toBeVisible();

  // Vorher öffnet sich keine Seite mit Werten.
  for (const path of ["/", "/konto", "/tagebuch", "/wir"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/einwilligung");
  }
  await agree(page);
  await page.goto("/einwilligung");
  await expect(page).toHaveURL("/");
  const { daten } = await (await page.request.get("/konto/export")).json();
  expect(daten.consents).toEqual([expect.objectContaining({ version: expect.any(String), agreed_at: expect.any(String) })]);
  // Der Code steht nie in einer Adresse, die ein Server sieht.
  const code = host.link.split("#")[1]!;
  expect(requested.map((url) => url.split("#")[0]).filter((url) => url!.includes(code))).toEqual([]);

  await host.page.reload();
  await expect(host.page.getByText("Gerade gibt es keinen offenen Code.")).toBeVisible();
  const late = await (await browser.newContext({ baseURL })).newPage();
  await late.goto(host.link);
  await fill(late, `spaet-${randomUUID()}@example.test`);
  await expect(problem(late)).toHaveText(/Dieser Code gilt nicht oder nicht mehr/);
  await expect(late.getByLabel("Einladungscode")).toHaveAccessibleDescription(/Dieser Code gilt nicht/);
  await late.context().close();
  await host.page.context().close();
});

test("wer nicht einladen darf, sieht nirgends einen Weg dorthin", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: "Jemanden einladen" })).toHaveCount(0);
  await page.goto("/wir/freunde");
  await expect(heading(page, "Freunde")).toBeVisible();
  await expect(page.getByRole("link", { name: "Jemanden einladen" })).toHaveCount(0);
  await page.goto("/konto/einladen");
  await expect(page).toHaveURL("/konto");
});

test("die Datenschutzseite ist ohne Anmeldung zu lesen und von Anmeldung, Registrierung und Einwilligung aus zu finden", async ({ page }) => {
  for (const path of ["/anmelden", "/registrieren"]) {
    await page.goto(path);
    await page.getByRole("link", { name: "Datenschutz" }).click();
    await expect(heading(page, "Datenschutz")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Bereiche" })).toHaveCount(0);
  }
  await page.getByRole("link", { name: "Zurück zur App" }).click();
  await expect(heading(page, "Anmelden")).toBeVisible();
  await signInNew(page);
  await page.getByRole("link", { name: "Datenschutz" }).click();
  await expect(heading(page, "Datenschutz")).toBeVisible();
});

test("nach einem Fehler bleibt alles Eingetippte stehen, und der Code gilt noch", async ({ page, browser, baseURL }) => {
  const host = await invite(browser, baseURL);
  const taken = host.email;
  await page.goto(host.link);
  await fill(page, taken);
  await expect(problem(page)).toHaveText("Mit dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich damit an.");
  await expect(page.getByRole("link", { name: "Zur Anmeldung" })).toBeVisible();
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveValue(PASSWORD);
  await expect(page.getByLabel("Einladungscode")).toHaveValue(host.link.split("#")[1]!);
  await page.getByLabel("E-Mail").fill(`gast-${randomUUID()}@example.test`);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(heading(page, "Deine Einwilligung")).toBeVisible();
  await host.page.context().close();
});

test("ohne Internet bleibt das Formular stehen und erklärt es", async ({ page, context }) => {
  await page.goto("/registrieren#7K3M-0000-ABCD-EFGH-JKMN");
  await expect(page.getByLabel("Einladungscode")).toHaveValue("7K3M-0000-ABCD-EFGH-JKMN");
  await context.setOffline(true);
  await fill(page, "gast@example.test");
  await expect(problem(page)).toHaveText(/Keine Verbindung/);
  await expect(page.getByLabel("E-Mail")).toHaveValue("gast@example.test");
});

test("Code zurückziehen: Er gilt sofort nicht mehr, und der Fokus bleibt auf der Seite", async ({ page, browser, baseURL }) => {
  const host = await invite(browser, baseURL);
  await host.page.getByRole("button", { name: /^Code vom .* zurückziehen$/ }).click();
  await expect(host.page.getByText("Der Code ist zurückgezogen.")).toBeVisible();
  await expect(host.page.locator(":focus")).toContainText("Der Code ist zurückgezogen.");
  await expect(linkField(host.page)).toHaveCount(0);
  await page.goto(host.link);
  await fill(page, `gast-${randomUUID()}@example.test`);
  await expect(problem(page)).toHaveText(/Dieser Code gilt nicht oder nicht mehr/);
  await host.page.context().close();
});

test("ohne Einwilligung gehen nur Herunterladen, Löschen und Abmelden", async ({ page }) => {
  const email = await signInNew(page);
  await expect(page.getByRole("navigation", { name: "Bereiche" })).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Daten herunterladen" }).click()]);
  expect(file.suggestedFilename()).toMatch(/^health-tracker-/);
  await page.getByRole("link", { name: "Alle Daten löschen" }).click();
  await page.getByLabel(/Tippe zur Bestätigung/).fill("löschen");
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByText("Alle deine Daten sind gelöscht.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(heading(page, "Anmelden")).toBeVisible();
});

test("auch ohne Einwilligung wird ein gescheitertes Herunterladen erklärt", async ({ page, request }) => {
  const email = await signInNew(page);
  await setBroken(request, email, "daten");
  await page.getByRole("link", { name: "Daten herunterladen" }).click();
  await expect(problem(page)).toHaveText("Das Herunterladen hat nicht geklappt. Versuch es später noch einmal.");
  await expect(problem(page)).toBeInViewport();
});

test("ein Häkchen allein reicht nicht", async ({ page }) => {
  await signInNew(page);
  await page.getByRole("checkbox", { name: /mindestens 16 Jahre/ }).check();
  await page.getByRole("button", { name: "Zustimmen und weiter" }).click();
  await expect(page).toHaveURL("/einwilligung");
  await page.goto("/");
  await expect(page).toHaveURL("/einwilligung");
});

test("wer angemeldet ist, kommt nicht zur Registrierung", async ({ page }) => {
  await signIn(page);
  await page.goto("/registrieren");
  await expect(page).toHaveURL("/");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`Registrierung, Einwilligung und Einladung sind gut lesbar und passen auf schmale Handys: ${colorScheme}`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/registrieren");
    await page.getByLabel("Einladungscode").fill("falsch");
    await fill(page, "gast@example.test");
    await expect(problem(page)).toBeVisible();
    await expectReadable(page, 8);
    await signInNew(page);
    await expectReadable(page, 10);
    await page.goto("/datenschutz");
    await expectReadable(page, 25);
    await context.clearCookies();
    await signIn(page, `einladend-${randomUUID()}@example.test`);
    await page.goto("/konto/einladen");
    await page.getByRole("button", { name: "Code erstellen" }).click();
    await expect(linkField(page)).toBeVisible();
    await expectReadable(page, 5);
  });
}
