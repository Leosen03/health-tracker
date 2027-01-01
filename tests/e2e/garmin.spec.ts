import { createCipheriv, randomBytes, randomUUID } from "node:crypto";
import { type Page, expect, test } from "@playwright/test";
import { localDay } from "../../diagramme/zeitraum";
import { shiftDay } from "../../heute/rechnen";
import { device, expectReadable, problem, signIn } from "../support/konto";

// Garmin ist nachgestellt (tests/support/anmeldung-server.mjs), Schlüssel und Werte sind erfunden.
const field = (page: Page) => page.getByLabel("Dein Schlüssel von Garmin");
const garmin = (page: Page) => page.getByRole("region", { name: "Garmin", exact: true });

async function openWithGarmin(page: Page) {
  await signIn(page);
  await expect(garmin(page)).toHaveCount(0);
  await page.locator("label", { has: page.getByRole("radio", { name: "Garmin" }) }).click();
  await expect(field(page)).toBeEnabled();
}

test("verbinden, Werte sehen und wieder trennen", async ({ page }) => {
  await openWithGarmin(page);
  await field(page).fill("falscher-schluessel");
  await garmin(page).getByRole("button", { name: "Garmin verbinden" }).click();
  await expect(problem(page)).toContainText("nimmt diesen Schlüssel nicht an");

  await field(page).fill("gueltig-erfunden");
  await garmin(page).getByRole("button", { name: "Garmin verbinden" }).click();
  await expect(garmin(page)).toContainText("Zuletzt geholt am");
  await expect(garmin(page)).toContainText("deine letzten 28 Tage sind da");
  await expect(field(page)).toHaveCount(0);
  expect(page.url()).not.toContain("gueltig");
  await page.reload();
  await expect(garmin(page)).toContainText("Zuletzt geholt am");
  expect(await page.content()).not.toContain("gueltig-erfunden");

  await page.goto("/trends/herz");
  await expect(page.getByRole("main")).toContainText("53");
  await page.goto("/trends/schlaf");
  await expect(page.getByRole("main")).toContainText("7 Std. 30 Min.");

  await page.goto("/konto");
  page.on("dialog", (dialog) => dialog.accept());
  await garmin(page).getByRole("button", { name: "Trennen" }).click();
  await expect(garmin(page)).toContainText("Die Verbindung ist getrennt");
  await expect(field(page)).toBeVisible();
  await page.goto("/trends/herz");
  await expect(page.getByRole("main")).toContainText("53");
});

/** Eine Verbindung, die noch nie abgerufen hat. Verschlüsselt wie in garmin/schloss.ts, mit dem Testgeheimnis aus playwright.config.ts. */
async function connectDirectly(own: Awaited<ReturnType<typeof device>>, key: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.alloc(32, "garmin"), iv).setAAD(Buffer.from(own.id));
  const body = Buffer.concat([cipher.update(key), cipher.final()]);
  await own.post("rpc/connect_garmin", { p_encrypted_key: Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64"), p_time_zone: "Europe/Berlin" });
}

test("beim Öffnen holt die App Neues und zeigt es ohne Neuladen", async ({ page, request }) => {
  const email = `garmin-${randomUUID()}@example.test`;
  await signIn(page, email);
  await connectDirectly(await device(request, email), "gueltig-erfunden");
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("53", { timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Übertragung" })).toContainText("Garmin ist verbunden");
  await expect(page.getByRole("main")).not.toContainText("noch nicht verbunden");
});

test("Body Battery, Stress, Blutsauerstoff und VO₂max stehen im Verlauf, „Dein Tag“ bleibt verständlich", async ({ page, request }) => {
  const email = `garmin-${randomUUID()}@example.test`;
  await signIn(page, email);
  await connectDirectly(await device(request, email), "gueltig-erfunden");
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("53", { timeout: 15_000 });
  await page.setViewportSize({ width: 320, height: 568 });
  const today = localDay(new Date(), "Europe/Berlin");
  // Der Monat von gestern: Am Monatsersten gibt es im neuen noch keinen abgeschlossenen Tag.
  await page.goto(`/trends/herz?ansicht=monat&tag=${shiftDay(today, -1)}`);
  const chart = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(async () => {
    await page.reload();
    await expect(chart("Body Battery")).toContainText("85 von 100", { timeout: 2_000 });
  }).toPass();
  await expect(chart("Stress, Garmin")).toContainText("27 von 100");
  await expect(chart("Blutsauerstoff")).toContainText("96 %");
  await expect(chart("VO₂max")).toContainText("47,3 ml/kg/min");
  await expect(page.getByRole("main")).toContainText("Stress ist der Schnitt des Tages, so wie Garmin ihn berechnet.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expectReadable(page, 5);

  await page.goto("/trends/tag");
  await expect(page.getByRole("main")).toContainText("Puls und Bewegung je Stunde fehlen für diesen Tag.");
  const tiles = page.getByRole("region", { name: "Alle Messwerte" }).getByRole("listitem");
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first()).toContainText("96");
  // An diesem Tag gibt es nur Body Battery und Stress. Die Uhr hat also etwas geschickt, nur nichts für diese Seite.
  await page.goto(`/trends/tag?tag=${shiftDay(today, -26)}`);
  await expect(page.getByRole("main")).toContainText("Für diesen Tag gibt es hier keine Werte.");
});

test("ein abgelaufener Schlüssel steht auf „Heute“ und unter „Konto“, mit dem Feld für den neuen", async ({ page, request }) => {
  const email = `garmin-${randomUUID()}@example.test`;
  await signIn(page, email);
  await connectDirectly(await device(request, email), "abgelaufen-erfunden");
  await page.goto("/");
  const note = page.getByRole("main").getByText("Garmin nimmt deinen Schlüssel nicht mehr an");
  await expect(note).toBeVisible({ timeout: 15_000 });
  await page.goto("/konto");
  await expect(note).toBeVisible();
  await field(page).fill("gueltig-neu");
  await garmin(page).getByRole("button", { name: "Garmin verbinden" }).click();
  await expect(garmin(page)).toContainText("Zuletzt geholt am");
  await expect(note).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`Verbinden ist gut lesbar: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openWithGarmin(page);
    await field(page).fill("gueltig-erfunden");
    await garmin(page).getByRole("button", { name: "Garmin verbinden" }).click();
    await expect(garmin(page)).toContainText("Zuletzt geholt am");
    await expectReadable(page, 10);
  });
}
