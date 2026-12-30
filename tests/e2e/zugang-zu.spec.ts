import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createKey, packet, send, signIn } from "../support/konto";
import { closedPort } from "../support/ports";

// Die App vor der Freischaltung: Auf dem Server fehlt REGISTRIERUNG. Alles geht wie immer, und nach einer Einwilligung fragt niemand.
test.use({ baseURL: `http://localhost:${closedPort}` });
const signInNew = (page: Parameters<typeof signIn>[0]) => signIn(page, `neu-${randomUUID()}@example.test`);

test("wer nie zugestimmt hat, kommt ohne Rückfrage an seine Werte", async ({ page, request }) => {
  await signInNew(page);
  expect((await send(request, await createKey(page))).status()).toBe(200);
  for (const path of ["/", "/tagebuch", "/wir/freunde", "/konto", "/konto/profil"]) {
    await page.goto(path);
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  const { daten } = await (await page.request.get("/konto/export")).json();
  expect(daten.daily_metrics).toHaveLength(packet.dailyMetrics.length);
  await page.goto("/einwilligung");
  await expect(page).toHaveURL("/");
});

test("Löschen geht wie immer und erwähnt weder Codes noch Einwilligung", async ({ page }) => {
  await signInNew(page);
  await createKey(page);
  await page.getByRole("link", { name: "Alle Daten löschen" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Tagebuch" })).toBeVisible();
  await expect(page.getByText(/Einladungscode|Einwilligung/)).toHaveCount(0);
  await page.getByLabel(/Tippe zur Bestätigung/).fill("löschen");
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByRole("status")).toHaveText("Alle deine Daten sind gelöscht.");
  await page.getByRole("link", { name: "Zurück zu Konto" }).click();
  await expect(page.getByText("Noch kein Schlüssel")).toBeVisible();
});

test("es gibt keine Codes und keine Registrierung", async ({ page }) => {
  await page.goto("/anmelden");
  await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Konto anlegen" })).toHaveCount(0);
  await page.goto("/registrieren");
  await expect(page.getByRole("button", { name: "Konto anlegen" })).toHaveCount(0);
  await signInNew(page);
  await expect(page.getByRole("link", { name: "Jemanden einladen" })).toHaveCount(0);
  await page.goto("/konto/einladen");
  await expect(page).toHaveURL("/konto");
});
