import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { type APIRequestContext, type Page, expect } from "@playwright/test";
import { contrast } from "./contrast";
import { API } from "./ports";

export const packet = JSON.parse(readFileSync("contracts/fixtures/ingest-request.json", "utf8"));
export const send = (request: APIRequestContext, key: string) => request.post("/api/ingest", { data: packet, headers: { authorization: `Bearer ${key}` } });
export const keyField = (page: Page) => page.getByLabel("Dein neuer Schlüssel");
export const problem = (page: Page) => page.getByRole("main").getByRole("alert");
export const setBroken = (request: APIRequestContext, email: string, broken: boolean | "daten" | "daily_metrics" | "entries" | "sleep_segments" | "workouts" | "workout_routes" | "workout_pulse" | "health_values" | "training_plans" | "rpc/compare_group" | "rpc/my_challenges" | "rpc/my_shared_items" | "rpc/save_recipe_photo") => request.post(`${API}/auth/v1/stoerung`, { data: { email, broken } });

/**
 * Ruft eine Adresse auf, gleich nachdem die App selbst die Seite gewechselt hat.
 * WebKit meldet Playwright jeden solchen Wechsel doppelt. Kommt die zweite Meldung spät, bricht Playwright den Aufruf ab, obwohl die App nichts mehr tut.
 * Noch einmal geht es nur, wenn die Störung die schon offene Adresse nennt. Leitet die App wirklich woandershin, bleibt es ein Fehler.
 */
export async function gotoAfterMove(page: Page, path: string, options?: Parameters<Page["goto"]>[1]) {
  const shown = page.url();
  return page.goto(path, options).catch((error: Error) => {
    if (!error.message.includes(`is interrupted by another navigation to "${shown}"`)) throw error;
    return page.goto(path, options);
  });
}

/** Meldet an und öffnet das Konto. */
export async function signIn(page: Page, email = `konto-${randomUUID()}@example.test`) {
  await page.goto("/anmelden");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill("richtiges-passwort");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
  await gotoAfterMove(page, "/konto");
  await expect(page.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
  return email;
}

/** Stimmt auf /einwilligung zu. Nötig bei einem neuen Konto und nach „Alle Daten löschen“, weil damit auch die Einwilligung endet. */
export async function agree(page: Page) {
  await expect(page.getByRole("heading", { level: 1, name: "Deine Einwilligung" })).toBeVisible();
  await page.getByRole("checkbox", { name: /mindestens 16 Jahre/ }).check();
  await page.getByRole("checkbox", { name: /willige ausdrücklich ein/ }).check();
  await page.getByRole("button", { name: "Zustimmen und weiter" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
}

export async function createKey(page: Page) {
  await page.getByRole("button", { name: "Schlüssel erstellen" }).click();
  await expect(keyField(page)).toHaveValue(/^ht_[\w-]{43}$/);
  return keyField(page).inputValue();
}

/** Genug Kontrast für jeden Text, und bei doppelter Schrift nichts abgeschnitten. */
export async function expectReadable(page: Page, atLeast: number) {
  // Schalter und Regler haben selbst keinen Text. Ihre Beschriftung wird mitgemessen.
  const texts = page.getByRole("main").locator("h1, h2, h3, dt, dd, p, label, input:not([type=hidden], [type=range], [type=radio], [role=switch]), button, a, li, li span");
  // Manche Seite füllt sich erst im Browser, etwa der Start eines Trainings.
  await expect.poll(() => texts.count()).toBeGreaterThan(atLeast);
  for (const text of await texts.all()) {
    // Im Zeichen einer Gruppe liegen die Symbole auf gezeichnetem Grund, den nur ein Bild zeigt. Sie haben keinen Text, und alles steht daneben noch einmal.
    if (await text.evaluate((element) => element.tagName === "SPAN" && !element.textContent?.trim() && element.closest("[aria-hidden=true]")?.querySelector("clipPath"))) continue;
    // Mitten in einem Übergang stimmen die Farben noch nicht. Dann wird kurz darauf noch einmal gemessen.
    await expect(async () => {
      const [color, background] = await text.evaluate((element) => {
        let holder: Element = element;
        while (getComputedStyle(holder).backgroundColor === "rgba(0, 0, 0, 0)" && holder.parentElement) holder = holder.parentElement;
        return [getComputedStyle(element).color, getComputedStyle(holder).backgroundColor] as const;
      });
      expect(contrast(color, background), `${await text.textContent()}: ${color} auf ${background}`).toBeGreaterThanOrEqual(4.5);
    }).toPass({ timeout: 3000, intervals: [100, 250, 500] });
  }
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

/** Trägt mit der Anmeldung dieser Person etwas ein, wie ein zweites Gerät. */
export async function device(request: APIRequestContext, email: string) {
  const headers = { apikey: "sb_publishable_test" };
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers, data: { email, password: "richtiges-passwort" } })).json();
  const post = async (path: string, data: object) => {
    const answer = await request.post(`${API}/rest/v1/${path}`, { headers: { ...headers, authorization: `Bearer ${session.access_token}` }, data });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  return {
    id: session.user.id as string,
    post,
    entry: (occurred_at: string, values: object) =>
      post("entries", { id: crypto.randomUUID(), occurred_at, time_zone: "Europe/Berlin", mood: null, energy: null, stress: null, caffeine_mg: null, alcohol_drinks: null, breathing_minutes: null, meditation_minutes: null, note: null, custom: {}, ...values }),
    async habit(name: string, day: string) {
      const id = crypto.randomUUID();
      await post("habits", { id, name, symbol: "leaf", weekly_goal: 7 });
      await post("habit_checks", { habit_id: id, day });
    },
  };
}
