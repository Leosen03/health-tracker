import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test } from "@playwright/test";
import { setBroken, signIn } from "../support/konto";

for (const [from, to, title] of [
  ["/trends", "/", "Heute"],
  ["/trends", "/wir", "Wir"],
  ["/trends", "/wir/freunde", "Freunde"],
  ["/trends", "/trends/schlaf", "Schlaf"],
  ["/trends", "/trends/herz", "Herz und Körper"],
  ["/eintragen", "/eintragen/ernaehrung", "Ernährung"],
  ["/eintragen", "/eintragen/gewohnheiten", "Gewohnheiten"],
  ["/eintragen", "/tagebuch", "Tagebuch"],
] as const) {
  test(`${title} geht beim Antippen sofort auf, auch wenn der Server noch rechnet`, async ({ page }) => {
    await signIn(page);
    let release = () => {};
    const answer = new Promise<void>((resolve) => (release = resolve));
    await page.route((url) => url.pathname === to, async (route) => {
      const headers = route.request().headers();
      if (headers.rsc && !headers["next-router-prefetch"]) await answer;
      await route.continue();
    });
    await page.goto(from, { waitUntil: "networkidle" }); // Bis dahin liegt der Platzhalter bereit.
    const heading = page.getByRole("heading", { level: 1, name: title, exact: true });
    const waiting = page.getByRole("main").getByText("Lädt", { exact: true });
    await page.locator(`a[href="${to}"]:visible`).last().click();
    await expect(heading).toBeVisible();
    await expect(waiting.first()).toBeAttached();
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

test("eine Störung beim Vorladen bleibt nicht hängen, eine beim Antippen wird gemeldet", async ({ page, request }) => {
  const path = "/trends/schlaf";
  const email = await signIn(page);
  let preloaded = false;
  await page.route((url) => url.pathname === path, async (route) => {
    preloaded = true;
    await setBroken(request, email, true);
    await route.continue();
  });
  await page.goto("/trends", { waitUntil: "networkidle" });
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
