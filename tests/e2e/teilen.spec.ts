import { type Page, expect, test } from "@playwright/test";
import { befriend, button, found, join, open, other, region } from "../support/freunde";
import { expectReadable, setBroken, signIn } from "../support/konto";

// Pläne und Rezepte teilen (6.5). Alle Personen, Pläne und Rezepte sind erfunden.
// Ohne Grafikkarte dauert jedes Bild der Muskelfigur lange, deshalb ohne Bewegung.
test.use({ contextOptions: { reducedMotion: "reduce" } });

const API = `http://localhost:${Number(process.env.TEST_PORT ?? 3210) + 1}`;
const HOME = "/wir/plaene";
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const cards = (page: Page) => page.getByRole("list", { name: "Geteilte Pläne und Rezepte" }).getByRole("listitem");

/** Legt Daten mit der Anmeldung der Person an. */
async function account(page: Page, email: string) {
  const session = await (await page.request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`${API}/rest/v1/${path}`, { headers: { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` }, data });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  return {
    removePlan: async (name: string) => {
      const answer = await page.request.delete(`${API}/rest/v1/training_plans?select=id&name=eq.${name}`, { headers: { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` } });
      expect(answer.ok(), await answer.text()).toBe(true);
    },
    plan: async (name: string) => {
      const own = `eigen-${crypto.randomUUID()}-br-a-h`;
      await post("training_exercises", { key: own, name: "Rampe hoch" });
      await post("training_plans", { id: crypto.randomUUID(), name, days: JSON.stringify([
        { name: "Tag A", items: [{ exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 }, { exercise: own, sets: 2, from: 10, to: 10, rest: 60 }] },
        { name: "Tag B", items: [{ exercise: "kniebeuge", sets: 5, from: 5, to: 5, rest: 180 }] },
      ]) });
    },
    recipe: async (name: string) => {
      const food = crypto.randomUUID();
      await post("foods", { id: food, name: "Rote Linsen", unit: "g", kcal: 300, fat: 2, carbohydrates: 50, protein: 24 });
      await post("rpc/save_recipe", { p_id: crypto.randomUUID(), p_name: name, p_portions: 2, p_meal: "dinner", p_minutes: 45, p_vegetarian: true, p_items: JSON.stringify([{ id: crypto.randomUUID(), food, amount: 200 }]) });
    },
  };
}

test("Plan: teilen, übernehmen, zurückziehen, und die Kopie bleibt", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await (await account(page, me.email)).plan("Push und Beine");
  await befriend(me, jona);
  const group = await found(me, "Lauftreff", ["Schritte"], [jona]);
  await join(jona, group);

  await page.goto(`/wir/gruppe/${group}`);
  await page.getByRole("link", { name: "Etwas teilen" }).click();
  await expect(heading(page, "Etwas teilen")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Push und Beine/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Lauftreff/ })).toBeChecked();
  await expect(page.getByText("Deine Gewichte und Trainings bleiben bei dir.")).toBeVisible();
  await expectReadable(page, 5);
  await page.getByRole("button", { name: "Kopie teilen" }).click();
  await expect(heading(page, "Push und Beine")).toBeVisible();
  await expect(page.getByText("Das hast du geteilt.")).toBeVisible();
  const address = new URL(page.url()).pathname;

  await jona.page.goto("/wir");
  const preview = region(jona.page, "Pläne und Rezepte");
  await expect(preview.getByText("Neu", { exact: true })).toBeVisible();
  await preview.getByRole("link", { name: "Push und Beine" }).click();
  await expect(heading(jona.page, "Push und Beine")).toBeVisible();
  await expect(jona.page.getByText(`von ${me.name}, für Lauftreff`)).toBeVisible();
  await jona.page.getByText("Tag A").click();
  await expect(jona.page.getByText("Rampe hoch", { exact: true })).toBeVisible();
  await expect(jona.page.getByText("3 × 8–12, Pause 1:30")).toBeVisible();
  await expectReadable(jona.page, 5);
  await expect(button(jona.page, "Entfernen", "Push und Beine")).toHaveCount(0);
  await button(jona.page, "In meine Pläne übernehmen", "Push und Beine").click();
  await expect(jona.page.getByText("Übernommen. Deine Kopie gehört nur dir.")).toBeVisible();
  await jona.page.getByRole("link", { name: "In deinen Plänen ansehen" }).click();
  await expect(jona.page).toHaveURL(/\/eintragen\/training\/workout\?plan=/);
  await expect(jona.page.getByText("Rampe hoch").first()).toBeVisible();
  const copy = jona.page.url();

  page.once("dialog", (dialog) => dialog.accept());
  await button(page, "Zurückziehen", "Push und Beine").click();
  await expect(heading(page, "Pläne und Rezepte")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Noch nichts geteilt" })).toBeVisible();
  await jona.page.goto(address);
  await expect(jona.page.getByRole("heading", { name: "Das wird hier nicht mehr geteilt" })).toBeVisible();
  await jona.page.goto(copy);
  await expect(jona.page.getByText("Rampe hoch").first()).toBeVisible();
  await jona.page.context().close();
});

test("Rezept: übernehmen, filtern, und Fremde sehen nichts", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  const own = await account(page, me.email);
  await Promise.all([own.plan("Ganzkörper"), own.recipe("Linsentopf")]);
  await befriend(me, jona);
  const group = await found(me, "Zu Hause", ["Schritte"], [jona]);
  await join(jona, group);
  for (const name of ["Ganzkörper", "Linsentopf"]) {
    await page.goto(`${HOME}/neu?gruppe=${group}`);
    await page.getByRole("radio", { name: new RegExp(name) }).check();
    await page.getByRole("button", { name: "Kopie teilen" }).click();
    await expect(heading(page, name)).toBeVisible();
  }
  const address = new URL(page.url()).pathname;

  await jona.page.goto(HOME);
  await expect(cards(jona.page)).toHaveCount(2);
  await expect(cards(jona.page).first()).toContainText("300 kcal je Portion");
  await expectReadable(jona.page, 5);
  await jona.page.getByRole("radio", { name: "Pläne" }).check();
  await expect(cards(jona.page)).toHaveText([/Ganzkörper/]);
  await jona.page.getByRole("radio", { name: "Rezepte" }).check();
  await cards(jona.page).getByRole("link", { name: "Linsentopf" }).click();
  await expect(jona.page.getByText("300 kcal", { exact: true })).toBeVisible();
  await expect(jona.page.getByRole("heading", { name: "Zutaten für 2 Portionen" })).toBeVisible();
  await expect(jona.page.getByRole("list", { name: "Zum Rezept" }).getByRole("listitem")).toHaveText(["Abendessen", "45 Minuten", "Vegetarisch"]);
  await expectReadable(jona.page, 5);
  await button(jona.page, "Zu meinen Rezepten", "Linsentopf").click();
  await jona.page.getByRole("link", { name: "In deinen Rezepten ansehen" }).click();
  await expect(jona.page).toHaveURL(/\/eintragen\/ernaehrung\/rezept\//);
  await expect(jona.page.getByLabel("Name", { exact: true })).toHaveValue("Linsentopf");
  await expect(jona.page.getByLabel("Dauer in Minuten")).toHaveValue("45");
  await jona.page.context().close();

  const stranger = await browser.newContext({ baseURL });
  const outside = await stranger.newPage();
  await signIn(outside);
  await outside.goto(address);
  await expect(outside.getByRole("heading", { name: "Das wird hier nicht mehr geteilt" })).toBeVisible();
  expect(await outside.content()).not.toContain("Linsentopf");
  await stranger.close();
});

test("vom eigenen Plan und Rezept direkt zum Teilen, dort ist es schon gewählt", async ({ page }) => {
  const me = { page, ...(await open(page)) };
  const own = await account(page, me.email);
  await Promise.all([own.plan("Ganzkörper"), own.recipe("Linsentopf")]);
  await found(me, "Allein", ["Schritte"]);

  await page.goto("/eintragen/ernaehrung/rezepte");
  await page.getByRole("button", { name: /Linsentopf/ }).click();
  await page.getByRole("link", { name: "Mit Gruppe teilen" }).click();
  await expect(page.getByRole("radio", { name: /Linsentopf/ })).toBeChecked();

  await page.goto("/eintragen/training");
  await page.getByRole("button", { name: /Tag A/ }).click();
  await page.getByRole("link", { name: "Mit Gruppe teilen" }).click();
  await expect(page.getByRole("radio", { name: /Ganzkörper/ })).toBeChecked();
  await page.getByRole("button", { name: "Kopie teilen" }).click();
  await expect(heading(page, "Ganzkörper")).toBeVisible();
});

test("anderswo gelöscht: eine Meldung, und mit dem nächsten Plan geht es weiter", async ({ page }) => {
  const me = { page, ...(await open(page)) };
  const own = await account(page, me.email);
  await Promise.all([own.plan("Push"), own.plan("Pull")]);
  await found(me, "Allein", ["Schritte"]);
  await page.goto(`${HOME}/neu`);
  await page.getByRole("radio", { name: /Push/ }).check();
  await own.removePlan("Push");
  await page.getByRole("button", { name: "Kopie teilen" }).click();
  await expect(page.getByText("Diesen Plan gibt es bei dir nicht mehr.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Pull/ })).toBeChecked();
  await page.getByRole("button", { name: "Kopie teilen" }).click();
  await expect(heading(page, "Pull")).toBeVisible();
});

test("zwei Gruppen: Die Karten nennen ihre Gruppe, und eine Gruppe zeigt nur ihre eigenen. Ein langer Name bleibt ganz lesbar", async ({ page }) => {
  const name = "Rote-Linsen-Suppe mit Kartoffeln, Karotten und Kokosmilch";
  const me = { page, ...(await open(page)) };
  await (await account(page, me.email)).recipe(name);
  const groups = [await found(me, "Lauftreff", ["Schritte"]), await found(me, "Zu Hause", ["Schritte"])];
  for (const group of groups) {
    await page.goto(`${HOME}/neu?gruppe=${group}`);
    await page.getByRole("button", { name: "Kopie teilen" }).click();
    await expect(heading(page, name)).toBeVisible();
  }
  const address = new URL(page.url()).pathname;

  await page.goto(HOME);
  await expect(cards(page)).toHaveText([/Zu Hause/, /Lauftreff/]);
  await page.goto(`/wir/gruppe/${groups[0]}`);
  await page.getByRole("link", { name: "Alle ansehen" }).click();
  await expect(page.getByText("Was in dieser Gruppe geteilt ist.")).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Lauftreff" })).toBeVisible();

  for (const size of ["100%", "200%", "51px"]) {
    await page.goto(address);
    await page.addStyleTag({ content: `html { font-size: ${size} !important; }` });
    // Der Name beginnt unter dem Teller und endet in der Karte.
    const place = await page.getByRole("main").locator("strong[aria-hidden]").evaluate((one) => {
      const [text, card] = [one.getBoundingClientRect(), one.parentElement!.parentElement!.getBoundingClientRect()];
      return { above: text.top - card.top, below: card.bottom - text.bottom, wide: one.scrollWidth - one.clientWidth };
    });
    expect(place.above, size).toBeGreaterThan(220);
    expect(place.below, size).toBeGreaterThan(0);
    expect(place.wide, size).toBeLessThanOrEqual(0);
  }
});

test("ohne Internet, ohne Gruppe, ohne eigene Pläne und bei einer Störung", async ({ page, context }) => {
  const me = { page, ...(await open(page)) };
  await page.goto(`${HOME}/neu`);
  await expect(page.getByRole("heading", { name: "Zuerst eine Gruppe" })).toBeVisible();
  const group = await found(me, "Allein", ["Schritte"]);
  await page.goto(`${HOME}/neu?gruppe=${group}`);
  await expect(page.getByRole("heading", { name: "Noch nichts zum Teilen" })).toBeVisible();
  await (await account(page, me.email)).plan("Push");
  await page.reload();
  await expect(page.getByText("Noch bist du allein")).toBeVisible();

  await context.setOffline(true);
  const send = page.getByRole("button", { name: "Kopie teilen" });
  await send.click();
  await expect(page.getByText("Keine Verbindung.")).toBeVisible();
  await context.setOffline(false);
  await send.click();
  await expect(heading(page, "Push")).toBeVisible();
  await page.goto(HOME);
  await expect(cards(page)).toHaveCount(1);

  await setBroken(page.request, me.email, "rpc/my_shared_items");
  await page.goto("/wir");
  await expect(region(page, "Pläne und Rezepte").getByText("Gerade nicht erreichbar")).toBeVisible();
  await page.goto(HOME);
  await expect(page.getByRole("heading", { name: "Gerade nicht erreichbar" })).toBeVisible();
  await setBroken(page.request, me.email, false);
});

test("alles passt auch mit der größten Schrift, und jede Fläche ist groß genug zum Tippen", async ({ page }) => {
  const me = { page, ...(await open(page)) };
  const own = await account(page, me.email);
  await Promise.all([own.plan("Ganzkörper"), own.recipe("Linsentopf")]);
  const group = await found(me, "Allein", ["Schritte"]);
  await page.goto(`${HOME}/neu?gruppe=${group}`);
  const paths = [`${HOME}/neu`, HOME];
  await page.getByRole("button", { name: "Kopie teilen" }).click();
  await expect(page).not.toHaveURL(/neu/);
  paths.push(new URL(page.url()).pathname);
  for (const path of paths) {
    await page.goto(path);
    const small = () => page.getByRole("main").locator("a, button, summary, label:has(input)").evaluateAll((all) => all.map((one) => ({ name: one.textContent, ...one.getBoundingClientRect().toJSON() })).filter(({ width, height }) => width < 43.9 || height < 43.9).map(({ name }) => name));
    await expect.poll(small, path).toEqual([]);
    await page.addStyleTag({ content: "html { font-size: 51px !important; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});
