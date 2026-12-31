import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { gotoAfterMove, setBroken, signIn } from "../support/konto";

/**
 * Öffnet eine Seite und wartet, bis `path` von dort aus vorgeladen ist. „networkidle“ allein genügt nicht:
 * Unter Last ist das Netz schon ruhig, bevor das Vorladen beginnt. Zuerst kommt nur der Aufbau („/_tree“), danach der Platzhalter.
 */
async function openAndPreload(page: Page, from: string, path: string) {
  const preloaded = page.waitForEvent("requestfinished", (request) => {
    const headers = request.headers();
    return new URL(request.url()).pathname === path && !!headers["next-router-prefetch"] && headers["next-router-segment-prefetch"] !== "/_tree";
  });
  await gotoAfterMove(page, from, { waitUntil: "networkidle" });
  await preloaded;
}

for (const [from, to, title] of [
  ["/trends", "/", "Heute"],
  ["/", "/trends", "Heute"],
  ["/tagebuch", "/eintragen/atemuebung", "Einträge"],
  ["/trends", "/wir", "Wir"],
  ["/trends", "/wir/freunde", "Freunde"],
  ["/trends", "/trends/schlaf", "Schlaf"],
  ["/trends", "/trends/herz", "Herz und Körper"],
  ["/trends", "/eintragen/ernaehrung", "Ernährung"],
  ["/eintragen/ernaehrung", "/eintragen/ernaehrung/rezepte", "Ernährung"],
  ["/trends", "/eintragen/training", "Training"],
  ["/eintragen/training", "/eintragen/training/laeufe", "Training"],
  ["/eintragen/training", "/eintragen/training/uebungen", "Training"],
  ["/eintragen/atemuebung", "/eintragen/gewohnheiten", "Einträge"],
  ["/trends", "/tagebuch", "Einträge"],
] as const) {
  test(`${to} geht beim Antippen sofort auf, auch wenn der Server noch rechnet`, async ({ page }) => {
    await signIn(page);
    let release = () => {};
    const answer = new Promise<void>((resolve) => (release = resolve));
    await page.route((url) => url.pathname === to, async (route) => {
      const headers = route.request().headers();
      if (headers.rsc && !headers["next-router-prefetch"]) await answer;
      await route.continue();
    });
    await openAndPreload(page, from, to);
    const heading = page.getByRole("heading", { level: 1, name: title, exact: true });
    const waiting = page.getByRole("main").getByText("Lädt", { exact: true });
    await page.locator(`a[href="${to}"]:visible`).last().click();
    await expect(waiting.first()).toBeAttached();
    await expect(heading).toBeVisible();
    release();
    await expect(waiting).toHaveCount(0);
    await expect(heading).toBeVisible();
    await expect(page).toHaveURL(to);
  });
}

test("trotz Platzhalter leitet der Server selbst zur Anmeldung um", async ({ request }) => {
  const folders = readdirSync("app", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("loading.tsx")).map((file) => dirname(file.replaceAll("\\", "/")));
  expect(folders.length).toBeGreaterThan(5);
  for (const folder of folders) {
    const path = "/" + folder.split("/").filter((part) => !part.startsWith("(")).join("/");
    const answer = await request.get(path, { maxRedirects: 0 });
    expect([answer.status(), answer.headers().location], path).toEqual([307, "/anmelden"]);
  }
});

test("auch bei Tabs ohne eigene Werte bleibt eine Störung beim Vorladen nicht hängen", async ({ page, request }) => {
  const email = await signIn(page);
  for (const [from, path, name] of [["/tagebuch", "/eintragen/atemuebung", "Einträge"], ["/", "/trends", "Heute"]] as const) {
    let preloaded = false;
    await page.route((url) => url.pathname === path, async (route) => {
      preloaded = true;
      await setBroken(request, email, true);
      await route.continue();
    });
    await openAndPreload(page, from, path);
    expect(preloaded, path).toBe(true);
    await page.unrouteAll();
    await setBroken(request, email, false);
    // Erst weiter, wenn die Antwort da ist. Bricht der nächste Aufruf sie ab, lädt Next.js in WebKit ersatzweise die ganze Seite und kommt ihm dazwischen.
    const answered = page.waitForEvent("requestfinished", (request) => {
      const headers = request.headers();
      return new URL(request.url()).pathname === path && !!headers.rsc && !headers["next-router-prefetch"];
    });
    await page.locator(`nav a[href="${path}"]:visible`).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await answered;
  }
});

test("eine Störung beim Vorladen bleibt nicht hängen, eine beim Antippen wird gemeldet", async ({ page, request }) => {
  const path = "/trends/schlaf";
  const email = await signIn(page);
  let preloaded = false;
  await page.route((url) => url.pathname === path, async (route) => {
    preloaded = true;
    await setBroken(request, email, true);
    await route.continue();
  });
  await openAndPreload(page, "/trends", path);
  expect(preloaded).toBe(true);
  await page.unrouteAll();
  const link = page.locator(`a[href="${path}"]:visible`).last();
  await setBroken(request, email, false);
  await link.click();
  await expect(page.getByRole("region", { name: "Schlafdauer" }).or(page.getByText("Noch keine")).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Schlaf");

  await setBroken(request, email, true);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "Gerade nicht erreichbar" })).toBeVisible();
  await setBroken(request, email, false);
});
