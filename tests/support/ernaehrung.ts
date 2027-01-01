import { randomUUID } from "node:crypto";
import { type APIRequestContext, type Page, expect } from "@playwright/test";
import { API } from "./ports";

type Meal = "Frühstück" | "Mittagessen" | "Abendessen" | "Snacks";
export const DAY = 86_400_000;

/** Öffnet das Blatt hinter dem Plus einer Mahlzeit. */
export async function addTo(page: Page, meal: Meal = "Snacks") {
  await page.getByRole("button", { name: `${meal}: etwas eintragen` }).click();
  await expect(page.getByRole("dialog", { name: meal, exact: true })).toBeVisible();
}

export const own = (page: Page) => page.getByRole("group", { name: "Eigene Produkte", exact: true });
/** Die eigenen Produkte liegen hinter dem Plus einer Mahlzeit. */
export async function showOwn(page: Page, meal: Meal = "Snacks") {
  await addTo(page, meal);
  // Im eigenen Blatt suchen: Ein eben geschlossenes blendet noch aus und hat dieselben Knöpfe.
  await page.getByRole("dialog", { name: meal, exact: true }).getByRole("button", { name: "Eigene", exact: true }).click();
  await expect(own(page)).toBeVisible();
}

/** Öffnet den Scanner. Ohne nachgebildete Kamera steht dort gleich das Feld für die Nummer. */
export async function showBarcode(page: Page, meal: Meal = "Snacks") {
  await addTo(page, meal);
  await page.getByRole("dialog", { name: meal, exact: true }).getByRole("button", { name: "Barcode scannen" }).click();
  await expect(page.getByRole("dialog", { name: "Barcode scannen" })).toBeVisible();
}

/** Schließt alle offenen Blätter, das oberste zuerst. */
export async function closeSheets(page: Page) {
  const open = page.locator("dialog[open]");
  for (let left = await open.count(); left > 0; left--) {
    await open.last().locator(":scope > div > div > button[aria-label='Schließen']").click();
    await expect(open).toHaveCount(left - 1);
  }
  // Ein geschlossenes Blatt blendet noch kurz aus.
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Klappt eine Mahlzeit auf, falls sie zu ist. Der Inhalt eines Tages ist nach dem Laden immer zu. */
export async function expand(page: Page, meal: Meal) {
  const toggle = page.getByRole("button", { name: new RegExp(`^${meal}(?!:)`) });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/** Schreibt an der App vorbei in den Nachbau, für Werte von früher und aus anderen Bereichen. Alles erfunden. */
export async function writer(request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const post = async (path: string, body: object) => {
    const answer = await request.post(`${API}/rest/v1/${path}`, { headers: { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` }, data: body });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  return {
    post,
    eat: (change: object) => post("food_log", { id: randomUUID(), occurred_at: new Date().toISOString(), time_zone: "Europe/Berlin", name: "Skyr", amount: 200, unit: "g", kcal: 60, protein: 11, fat: 0.2, carbohydrates: 4, ...change }),
    train: (change: object) => post("workouts", { id: randomUUID(), started_at: new Date().toISOString(), time_zone: "Europe/Berlin", seconds: 2700, name: "Oberkörper A", program: "gym", goal: "build", kcal: 280, sets: [{ exercise: "bankdruecken", set: 1, reps: 8, weight: 60 }], ...change }),
  };
}
