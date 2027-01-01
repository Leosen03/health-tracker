import { randomUUID } from "node:crypto";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { expectReadable, setBroken, signIn } from "../support/konto";
import { API } from "../support/ports";

// Ohne Grafikkarte dauert jedes Bild der Figuren lange. Die Bewegung prüfen heute.spec.ts und training.spec.ts.
const calm = { reducedMotion: "reduce" } as const;
test.use({ contextOptions: calm });

const DAY = 86_400_000;
const all = ["orb", "training", "food", "week", "weight", "recovery", "hints", "habits", "values", "transfer", "report"];
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const toggle = (page: Page, name: string) => page.getByRole("switch", { name, exact: true });
const food = (page: Page) => page.getByRole("region", { name: "Heute gegessen" });

/** Legt Daten mit der Anmeldung der Person an. Alles erfunden. */
async function data(request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const headers = { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` };
  const post = async (path: string, body: object) => {
    const answer = await request.post(`${API}/rest/v1/${path}`, { headers, data: body });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  return {
    id: session.user.id as string, post,
    read: async (path: string) => (await request.get(`${API}/rest/v1/${path}`, { headers })).json(),
    eat: (change: object) => post("food_log", { id: randomUUID(), occurred_at: new Date().toISOString(), time_zone: "Europe/Berlin", name: "Skyr", amount: 200, unit: "g", kcal: 60, protein: 11, fat: 0.2, carbohydrates: 4, ...change }),
    train: (ago: number, change: object = {}) => post("workouts", {
      id: randomUUID(), started_at: new Date(Date.now() - ago * DAY).toISOString(), time_zone: "Europe/Berlin", seconds: 2700, name: "Oberkörper A", program: "gym", goal: "build", kcal: 280, sets: [{ exercise: "bankdruecken", set: 1, reps: 8, weight: 60 }], ...change,
    }),
  };
}
/** Trainingstage liegen auf dem Gerät. 0 ist Montag. */
const plan = (page: Page, person: string, days: number[]) => page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [`training-tage:${person}`, JSON.stringify(days)]);
/** Der Wochentag, den Browser und Server gerade haben. */
const weekday = (page: Page) => page.evaluate(() => (new Date().getDay() + 6) % 7);

test("Bausteine an- und ausschalten, sortieren und zurücksetzen, und jeder hat seine eigene Seite", async ({ page, request, browser, baseURL }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Erholung" })).toBeVisible();
  await page.getByRole("link", { name: "Anpassen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Startseite anpassen" })).toBeVisible();
  await expect(toggle(page, "Erholung")).toBeChecked();
  await expect(toggle(page, "Gegessen")).not.toBeChecked();

  // Schnell hintereinander: Am Ende zählt der letzte Stand.
  for (const name of ["Kugel", "Morgen und Abend", "Auffälligkeiten", "Gewohnheiten", "Werte der Uhr", "Übertragung"]) await toggle(page, name).uncheck();
  await toggle(page, "Training heute").check();
  await toggle(page, "Gegessen").check();
  await button(page, "Reihenfolge ändern").click();
  const rows = page.getByRole("list", { name: "Reihenfolge auf der Startseite" }).getByRole("listitem");
  await expect(rows).toHaveText(["Erholung", "Training heute", "Gegessen"]);
  // Safari gibt angetippten Knöpfen keinen Fokus, deshalb hier mit der Tastatur.
  await button(page, "Gegessen: früher").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(rows).toHaveText(["Gegessen", "Erholung", "Training heute"]);
  // Der Fokus wandert mit der Zeile mit.
  await expect(button(page, "Gegessen: früher")).toBeFocused();
  await expect(button(page, "Gegessen: früher")).toHaveAttribute("aria-disabled", "true");
  await expect.poll(() => own.read("settings?select=home,watch")).toEqual([{ home: ["food", "recovery", "training", "ohne-kugel"], watch: null }]);
  await button(page, "Fertig sortiert").click();

  await page.getByRole("link", { name: "Zu „Heute“" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(3);
  await expect(page.getByRole("heading", { level: 2 }).nth(0)).toHaveText("Heute gegessen");
  await expect(page.getByRole("heading", { level: 2 }).nth(1)).toHaveText("Erholung");
  await expect(page.getByRole("heading", { name: "Übertragung" })).toHaveCount(0);
  await page.reload();
  await expect(food(page)).toBeVisible();

  const other = await (await browser.newContext({ baseURL, ...calm })).newPage();
  await signIn(other);
  await other.goto("/");
  await expect(other.getByRole("heading", { name: "Übertragung" })).toBeVisible();
  await expect(food(other)).toHaveCount(0);
  await other.context().close();

  // Die Uhr teilt sich die Zeile mit der Auswahl.
  await page.goto("/konto");
  await page.getByRole("radio", { name: "Garmin" }).check();
  await expect.poll(() => own.read("settings?select=home,watch")).toEqual([{ home: ["food", "recovery", "training", "ohne-kugel"], watch: "garmin" }]);

  await page.goto("/anpassen");
  for (const name of ["Erholung", "Training heute", "Gegessen"]) await toggle(page, name).uncheck();
  await expect.poll(() => own.read("settings?select=home")).toEqual([{ home: ["ohne-kugel"] }]);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Hier ist noch nichts" })).toBeVisible();
  await page.getByRole("link", { name: "Startseite anpassen" }).click();
  await button(page, "Wie am Anfang").click();
  await expect(toggle(page, "Übertragung")).toBeChecked();
  await expect.poll(() => own.read("settings?select=home,watch")).toEqual([{ home: null, watch: "garmin" }]);
});

test("ohne Verbindung sagt die Seite Bescheid und speichert danach", async ({ page, request, context }) => {
  const own = await data(request, await signIn(page));
  await page.goto("/anpassen", { waitUntil: "networkidle" });
  await context.setOffline(true);
  await toggle(page, "Gegessen").check();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Keine Verbindung");
  await expect(toggle(page, "Gegessen")).toBeChecked();
  await context.setOffline(false);
  await button(page, "Noch einmal speichern").click();
  await expect.poll(async () => (await own.read("settings?select=home"))[0]?.home).toContain("food");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("ist die Auswahl nicht zu laden, bleibt „Heute“ benutzbar und nichts wird überschrieben", async ({ page, request }) => {
  const email = await signIn(page);
  const own = await data(request, email);
  await own.post("settings", { home: ["food"] });
  await request.post(`${API}/auth/v1/stoerung`, { data: { email, broken: "settings" } });
  await page.goto("/");
  await expect(page.getByText("Deine Auswahl für diese Seite lässt sich gerade nicht laden.")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("region", { name: "Erholung" })).toBeVisible();
  await page.goto("/anpassen");
  await expect(page.getByRole("heading", { name: "Gerade nicht zu laden" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("switch")).toHaveCount(0);
  await setBroken(request, email, false);
  await page.goto("/");
  await expect(food(page)).toBeVisible();
});

test("fällt ein Baustein aus, bleiben die anderen stehen", async ({ page, request }) => {
  test.slow();
  const email = await signIn(page);
  const own = await data(request, email);
  await own.post("settings", { home: all });
  await plan(page, own.id, [await weekday(page)]);
  const lost = {
    daily_metrics: ["Deine Erholung lässt sich gerade nicht laden.", "Die Werte deiner Uhr lassen sich gerade nicht laden."],
    sync_runs: ["Deine letzte Übertragung lässt sich gerade nicht laden."],
    training_plans: ["Dein Trainingsplan lässt sich gerade nicht laden."],
    food_log: ["Dein Tagesprotokoll lässt sich gerade nicht laden."],
  };
  for (const [table, messages] of Object.entries(lost)) {
    await request.post(`${API}/auth/v1/stoerung`, { data: { email, broken: table } });
    await page.goto("/");
    for (const message of messages) await expect(page.getByText(message)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
    await expect(food(page)).toHaveCount(table === "food_log" ? 0 : 1);
    // Ohne den eigenen Plan stünde womöglich das falsche Training da.
    await expect(page.getByRole("link", { name: "Training starten" })).toHaveCount(table === "training_plans" ? 0 : 1);
  }
});

test("Gegessen zeigt Summe, Rest und Wasser von heute, und sagt, wenn Angaben fehlen", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.post("settings", { home: ["food"] });
  await page.goto("/");
  await expect(food(page)).toContainText("Noch kein Kalorienziel.");
  await expect(food(page).getByRole("link", { name: "Ziele festlegen" })).toBeVisible();

  await own.post("nutrition_goals", { kcal: 2000, protein: 150, fat: 70, carbohydrates: 220, water: 2500 });
  await own.eat({ kcal: 250, amount: 300 });
  await own.eat({ name: "Wasser", amount: 750, unit: "ml", water: true, kcal: null, protein: null, fat: null, carbohydrates: null });
  await own.eat({ kcal: 900, amount: 900, occurred_at: new Date(Date.now() - 2 * DAY).toISOString() });
  await page.reload();
  await expect(food(page)).toContainText("750von 2.000 kcal");
  await expect(food(page)).toContainText("Noch 1.250 kcal bis zu deinem Ziel");
  await expect(food(page).getByRole("group", { name: "Eiweiß" })).toContainText("33 von 150 g");
  await expect(food(page).getByRole("group", { name: "Wasser" })).toContainText("750 von 2.500 ml");

  await own.eat({ name: "Ohne Angabe", kcal: null });
  await page.reload();
  await expect(food(page)).toContainText("mindestens750");
  await expect(food(page)).toContainText("Höchstens noch 1.250 kcal");
  await own.eat({ kcal: 500, amount: 300 });
  await page.reload();
  await expect(food(page)).toContainText("250 kcal über deinem Ziel");
  await food(page).getByRole("link", { name: "Essen eintragen" }).click();
  await expect(page).toHaveURL("/eintragen/ernaehrung");
});

test("Training heute: Es steht an, es ist geschafft, oder es ist Pause", async ({ page, request }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  await own.post("settings", { home: ["training", "week"] });
  const today = await weekday(page);
  await plan(page, own.id, [today]);
  const main = page.getByRole("main");
  await page.goto("/");
  await expect(main).toContainText("Heute steht Training an");
  const link = page.getByRole("link", { name: "Training starten" });
  const name = await page.getByRole("heading", { level: 2 }).first().innerText();
  await link.click();
  await expect(page.getByRole("main")).toContainText(name);
  await expect(button(page, "Los")).toBeVisible();

  // Ein Lauf ersetzt das Training nicht.
  await own.train(0, { name: "Lauf", program: "lauf", sets: [{ exercise: "laufen", set: 1, seconds: 1500 }] });
  await page.goto("/");
  await expect(main).toContainText("Heute steht Training an");
  await own.train(0);
  await page.reload();
  await expect(main).toContainText("Training geschafft");
  await expect(main).toContainText("45 Minuten, etwa 280 kcal");
  await expect(link).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Trainingswoche" })).toContainText("1 von 1 diese Woche");
});

test("an freien Tagen steht das nächste Training da", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.post("settings", { home: ["training", "ohne-kugel"] });
  await plan(page, own.id, [((await weekday(page)) + 1) % 7]);
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("Heute ist Pause. Als Nächstes:");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(/, morgen$/);
  await expect(page.getByRole("link", { name: "Training starten" })).toHaveCount(0);
  await page.getByRole("link", { name: "Training ansehen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Workout" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar auf kleinen Bildschirmen und mit größter Schrift, mit allen Bausteinen: ${colorScheme}`, async ({ page, request }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    const own = await data(request, await signIn(page));
    await own.post("settings", { home: all });
    await own.post("nutrition_goals", { kcal: 2000, protein: 150, fat: 70, carbohydrates: 220, water: 2500 });
    await own.post("training_goals", { goal: "build", steps: 8000, runs: 2, run_minutes: 30 });
    await own.eat({});
    await own.train(0);
    await own.post("weight_entries", { day: new Date(Date.now() - DAY).toISOString().slice(0, 10), weight: 80 });
    await page.goto("/", { waitUntil: "networkidle" });
    await expectReadable(page, 40);
    await page.goto("/anpassen");
    await expectReadable(page, 20);
    await page.goto("/anpassen");
    // Knöpfe am Rand der Liste sind absichtlich blass, sie tun nichts. Hier zählt nur, ob alles auf den Bildschirm passt.
    await button(page, "Reihenfolge ändern").click();
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("ohne Anmeldung geht es zur Anmeldung", async ({ page }) => {
  await page.goto("/anpassen");
  await expect(page).toHaveURL(/\/anmelden/);
});
