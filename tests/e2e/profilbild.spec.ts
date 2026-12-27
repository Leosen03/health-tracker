import { randomUUID } from "node:crypto";
import { type Page, expect, test } from "@playwright/test";
import { expectReadable, problem, signIn } from "../support/konto";

const PATH = "/konto/profil";
const picker = (page: Page) => page.locator("input[type=file]");
const button = (page: Page, name: string) => page.getByRole("button", { name });
type Profile = { picture: string | null; picture_content: string | null };
const profile = async (page: Page) => (await (await page.request.get("/konto/export")).json()).daten.profiles[0] as Profile;

/** Meldet an und wählt einen Namen. Namen gibt es nur einmal, und alle Tests teilen sich eine Datenbank. */
async function open(page: Page) {
  await signIn(page);
  await page.goto(PATH);
  await page.getByRole("textbox", { name: "Benutzername" }).fill(`b_${randomUUID().slice(0, 8)}`);
  await button(page, "Speichern").click();
  await expect(button(page, "Bild wählen")).toBeVisible();
}

/** Ein Bild im Querformat, links rot, in der Mitte grün, rechts blau, mit einem erfundenen Aufnahmeort in den Angaben. */
async function photo(page: Page, type = "image/jpeg") {
  const base64 = await page.evaluate((kind) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [900, 300];
    const context = canvas.getContext("2d")!;
    for (const [index, color] of ["#ff0000", "#00ff00", "#0000ff"].entries()) {
      context.fillStyle = color;
      context.fillRect(index * 300, 0, 300, 300);
    }
    return canvas.toDataURL(kind, 0.9).split(",")[1]!;
  }, type);
  const bytes = Buffer.from(base64, "base64");
  if (type !== "image/jpeg") return { name: "bild.png", mimeType: type, buffer: bytes };
  const place = Buffer.from("Exif\0\0Aufnahmeort: erfunden");
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, 0, place.length + 2]), place]);
  return { name: "bild.jpg", mimeType: type, buffer: Buffer.concat([bytes.subarray(0, 2), segment, bytes.subarray(2)]) };
}

/** Größe und Farbe an drei Stellen, so wie der Browser das Bild zeigt. */
const look = (page: Page, path: string) => page.evaluate(async (address) => {
  const image = await createImageBitmap(await (await fetch(address)).blob());
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [image.width, image.height];
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0);
  const greenest = (x: number) => [...context.getImageData(x, 128, 1, 1).data].slice(0, 3).map((value) => (value > 128 ? 1 : 0)).join("");
  return { size: [image.width, image.height], colors: [greenest(8), greenest(128), greenest(247)] };
}, path);

test("Bild wählen: quadratisch, klein und ohne Aufnahmeort, danach ersetzen und entfernen", async ({ page }) => {
  await open(page);
  const file = await photo(page);
  expect(file.buffer.includes("Aufnahmeort")).toBe(true);
  await picker(page).setInputFiles(file);
  await expect(page.getByText("Dein Bild ist gespeichert.")).toBeVisible();
  const { picture, picture_content } = await profile(page);
  const path = `${PATH}/bild/${picture}`;
  await expect(page.locator(`[style*="${picture}"]`)).toBeVisible();
  expect(await look(page, path)).toEqual({ size: [256, 256], colors: ["010", "010", "010"] });

  const answer = await page.request.get(path);
  expect(answer.headers()).toMatchObject({ "content-type": "image/jpeg", "x-content-type-options": "nosniff" });
  expect(answer.headers()["cache-control"]).toContain("no-store");
  const served = await answer.body();
  expect(served.includes("Exif")).toBe(false);
  expect(served.toString("base64")).toBe(picture_content);

  await picker(page).setInputFiles(await photo(page, "image/png"));
  await expect.poll(async () => (await profile(page)).picture).not.toBe(picture);
  expect((await page.request.get(path)).status()).toBe(404);

  await button(page, "Entfernen").click();
  await expect(page.getByText("Dein Bild ist entfernt.")).toBeVisible();
  await expect(button(page, "Bild wählen")).toBeFocused();
  await expect(button(page, "Entfernen")).toHaveCount(0);
  expect(await profile(page)).toMatchObject({ picture: null, picture_content: null });
});

test("ein Fremder und ein Abgemeldeter bekommen das Bild nicht", async ({ page, browser, baseURL, request }) => {
  await open(page);
  await picker(page).setInputFiles(await photo(page));
  await expect(page.getByText("Dein Bild ist gespeichert.")).toBeVisible();
  const path = `${PATH}/bild/${(await profile(page)).picture}`;
  expect((await page.request.get(path)).status()).toBe(200);
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signIn(other);
  expect((await other.request.get(path)).status()).toBe(404);
  await other.context().close();
  const answer = await request.get(path, { maxRedirects: 0 });
  expect(answer.status()).toBe(307);
  expect(answer.headers().location).toBe("/anmelden");
});

test("was kein Bild ist, wird erklärt, und dieselbe Datei lässt sich noch einmal wählen", async ({ page }) => {
  await open(page);
  for (let turn = 0; turn < 2; turn++) {
    await picker(page).setInputFiles({ name: "bild.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<script>alert(1)</script>") });
    await expect(problem(page)).toHaveText("Dieses Bild lässt sich nicht öffnen. Nimm ein anderes.");
  }
  expect((await profile(page)).picture).toBeNull();
});

test("ohne Internet und bei verlorener Antwort bleibt nichts unklar", async ({ page, context }) => {
  await open(page);
  const file = await photo(page);
  await context.setOffline(true);
  await picker(page).setInputFiles(file);
  await expect(problem(page)).toContainText("Keine Verbindung.");
  await context.setOffline(false);
  expect((await profile(page)).picture).toBeNull();

  // Der Server speichert noch, aber die App erfährt es nicht. WebKit reicht Dateien in route.fetch() nicht weiter, deshalb speichert ein zweiter Tab.
  const second = await context.newPage();
  await second.goto(PATH);
  let lost = 0;
  await page.route(`**${PATH}`, async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await picker(second).setInputFiles(file);
    await expect(second.getByText("Dein Bild ist gespeichert.")).toBeVisible();
    await route.abort();
  });
  await picker(page).setInputFiles(file);
  await expect(button(page, "Bild ändern")).toBeVisible();
  await expect(problem(page)).toContainText("sieh nach, ob es trotzdem gespeichert ist");
  expect((await profile(page)).picture).not.toBeNull();
});

test("ohne Bild stehen die Anfangsbuchstaben da, ohne Namen gibt es noch kein Bild", async ({ page }) => {
  await signIn(page);
  await page.goto(PATH);
  await expect(page.getByRole("heading", { name: "Benutzername" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bild", exact: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Benutzername" }).fill(`zoe_${randomUUID().slice(0, 8)}`);
  await button(page, "Speichern").click();
  await expect(page.locator("[data-tone]").filter({ hasText: /^Z[\dA-F]$/ })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar und groß genug zum Tippen: ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    await open(page);
    await picker(page).setInputFiles(await photo(page));
    await expect(page.getByText("Dein Bild ist gespeichert.")).toBeVisible();
    for (const name of ["Bild ändern", "Entfernen"]) {
      const { width, height } = (await button(page, name).boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
    if (process.env.BILD) await page.screenshot({ path: `${process.env.BILD}/profilbild-${info.project.name}-${colorScheme}.png`, fullPage: true });
    await page.setViewportSize({ width: 320, height: 568 });
    await expectReadable(page, 10);
  });
}
