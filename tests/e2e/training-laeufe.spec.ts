import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { expectReadable, setBroken, signIn } from "../support/konto";
import { API } from "../support/ports";

// Alles erfunden.
const PATH = "/eintragen/training";
const RUNS = `${PATH}/laeufe`;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sums = (page: Page) => page.getByRole("region", { name: "Summen" });
const tile = (page: Page, name: string) => page.getByRole("list", { name: "Auf einen Blick" }).getByRole("listitem").filter({ hasText: name });
const list = (page: Page) => page.getByRole("list", { name: "Deine Läufe" }).getByRole("listitem");
const sheet = (page: Page) => page.getByRole("dialog", { name: "Lauf eintragen" });
const [minutes, distance] = [(page: Page) => sheet(page).getByLabel("Wie viele Minuten?"), (page: Page) => sheet(page).getByLabel("Strecke in km (freiwillig)")];

async function data(request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const headers = { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` };
  const post = async (path: string, body: object) => {
    const answer = await request.post(`${API}/rest/v1/${path}`, { headers, data: body });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  return {
    post,
    runs: async () => (await request.get(`${API}/rest/v1/workouts?select=name,program,seconds,distance_m&order=seconds.asc`, { headers })).json() as Promise<object[]>,
    run: (started_at: string, seconds: number, distance_m: number | null, more: object = {}) => post("workouts", {
      id: crypto.randomUUID(), started_at, time_zone: "Europe/Berlin", seconds, name: "Lauf", program: "lauf", goal: "build", kcal: 390, sets: [{ exercise: "laufen", set: 1, seconds }], distance_m, ...more,
    }),
  };
}

test("Summe und Liste: Ohne Strecke fehlen Distanz und Tempo, und es steht da, für wie viele Läufe sie gilt", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.run("2026-03-10T17:00:00Z", 2050, 6200);
  await own.run("2026-03-11T17:00:00Z", 1800, 5230, { kcal: null });
  await own.run("2026-03-13T17:00:00Z", 1500, null);
  await own.run("2026-04-02T17:00:00Z", 1200, null);
  await own.post("workouts", { id: crypto.randomUUID(), started_at: "2026-03-12T17:00:00Z", time_zone: "Europe/Berlin", seconds: 3600, name: "Oberkörper A", program: "gym", goal: "build", kcal: 310, sets: [{ exercise: "bankdruecken", set: 1, reps: 8 }, { exercise: "laufen", set: 1, seconds: 900 }] });
  await page.goto(`${RUNS}?ansicht=woche&tag=2026-03-15`);
  await expect(sums(page)).toContainText("1:29:10");
  await expect(sums(page).getByRole("definition")).toHaveText(["3", "11,43", "780"]);
  await expect(sums(page)).toContainText("Distanz für 2 von 3 Läufen. Kalorien für 2 von 3 Läufen.");
  // Laufen am Ende eines Krafttrainings gehört zum Workout.
  await expect(list(page)).toHaveCount(4);
  await expect(list(page).nth(0).getByRole("term")).toHaveText(["Zeit"]);
  await expect(list(page).nth(2)).toContainText("Mi., 11. März");
  await expect(list(page).nth(2).getByRole("term")).toHaveText(["Zeit", "km", "Min. je km"]);
  await expect(list(page).nth(2)).toContainText("5,23");
  await expect(list(page).nth(2)).toContainText("5:44");

  // Ist gar keine Strecke bekannt, steht ein Strich da und keine 0.
  await page.goto(`${RUNS}?ansicht=monat&tag=2026-04-15`);
  await expect(sums(page).getByRole("definition")).toHaveText(["1", /^–/, "390"]);
  await expect(sums(page)).not.toContainText("Läufen.");
});

test("eintragen mit und ohne Strecke, auch ohne Netz, und jeder Lauf zählt nur einmal", async ({ page, request, context }) => {
  const own = await data(request, await signIn(page));
  await own.post("training_goals", { goal: "keep", steps: 8000, runs: 2, run_minutes: 25 });
  await page.goto(PATH);
  await page.getByRole("navigation", { name: "Ansichten" }).getByRole("link", { name: "Läufe" }).click();
  await expect(page.getByText("Trag deinen ersten Lauf ein")).toBeVisible();
  await expect(page.getByText("Lädt", { exact: true })).toHaveCount(0);
  await context.setOffline(true);
  await button(page, "Lauf eintragen").click();
  await expect(minutes(page)).toHaveValue("25");
  await minutes(page).fill("500");
  await button(page, "Speichern").click();
  await expect(sheet(page)).toContainText("Gib 5 bis 120 Minuten ein.");
  await minutes(page).fill("32");
  for (const [text, problem] of [["viel", "Gib 0,1 bis 100 Kilometer ein"], ["0,05", "Gib 0,1 bis 100 Kilometer ein"], ["62", "schneller als 30 km/h"]] as const) {
    await distance(page).fill(text);
    await button(page, "Speichern").click();
    await expect(sheet(page)).toContainText(problem);
  }
  await expect(list(page)).toHaveCount(0);
  await distance(page).fill("6,2");
  await button(page, "Speichern").click();
  await expect(sheet(page)).toBeHidden();
  await expect(list(page)).toHaveText([/Wartet/]);
  await expect(sums(page).getByRole("definition").first()).toHaveText("1");
  expect(await own.runs()).toEqual([]);
  await context.setOffline(false);
  await expect.poll(own.runs).toEqual([{ name: "Lauf", program: "lauf", seconds: 1920, distance_m: 6200 }]);
  await expect(list(page).getByRole("link")).toHaveCount(1);
  await expect(sums(page).getByRole("definition").first()).toHaveText("1");

  await button(page, "Lauf eintragen").click();
  await minutes(page).fill("40");
  await distance(page).fill("");
  await button(page, "Speichern").click();
  await expect.poll(own.runs).toEqual([{ name: "Lauf", program: "lauf", seconds: 1920, distance_m: 6200 }, { name: "Lauf", program: "lauf", seconds: 2400, distance_m: null }]);
  await page.reload();
  await expect(sums(page)).toContainText("Distanz für 1 von 2 Läufen.");
  // Der Wochenplan zählt sie weiter, die Übersicht nicht.
  await page.goto(`${PATH}/workout`);
  await expect(tile(page, "Läufe")).toContainText("2 von 2");
  await expect(tile(page, "Trainings")).toContainText("0 von 4");
  await page.goto(PATH);
  await expect(sums(page).getByRole("definition").first()).toHaveText("0");
  await expect(page.getByText("Nach deinem ersten Training stehen hier")).toBeVisible();
});

test("die Summe springt beim Speichern nicht kurz zurück", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await page.goto(RUNS);
  await expect(page.getByText("Lädt", { exact: true })).toHaveCount(0);
  await sums(page).evaluate((region) => {
    const seen = ((window as unknown as { seen: string[] }).seen = [region.querySelector("dd")!.textContent!]);
    new MutationObserver(() => {
      const now = region.querySelector("dd")!.textContent!;
      if (now !== seen.at(-1)) seen.push(now);
    }).observe(region, { childList: true, characterData: true, subtree: true });
  });
  for (const count of [1, 2]) {
    await button(page, "Lauf eintragen").click();
    await button(page, "Speichern").click();
    await expect.poll(async () => (await own.runs()).length).toBe(count);
    await expect(list(page).getByRole("link")).toHaveCount(count);
  }
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["0", "1", "2"]);
});

test("ein neuer Lauf gilt auch dann als gespeichert, wenn gerade eine frühere Woche dasteht", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await page.goto(`${RUNS}?ansicht=woche&tag=2026-03-15`);
  await button(page, "Lauf eintragen").click();
  await button(page, "Speichern").click();
  await expect.poll(async () => (await own.runs()).length).toBe(1);
  await expect(list(page).getByRole("link")).toHaveCount(1);
  await expect(list(page)).not.toContainText("Wartet");
  await expect(sums(page).getByRole("definition").first()).toHaveText("0");
});

test("ein Lauf, der schon vor dem Update auf dem Gerät wartete, geht noch raus", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await page.goto(RUNS);
  await expect(page.getByText("Lädt", { exact: true })).toHaveCount(0);
  // Die echte Ablage der App, mit einem Eintrag ohne Strecke wie bisher.
  await page.route("**/eintragen/training/laeufe", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await button(page, "Lauf eintragen").click();
  await button(page, "Speichern").click();
  await expect(list(page)).toHaveText([/Wartet/]);
  const stored = await page.evaluate(() => Object.values(localStorage).filter((value) => value.includes('"program":"lauf"')));
  expect(stored).toHaveLength(1);
  expect(stored[0]).not.toContain("distance");
  await page.unrouteAll({ behavior: "wait" });
  await page.reload();
  await expect.poll(own.runs).toEqual([{ name: "Lauf", program: "lauf", seconds: 1800, distance_m: null }]);
  await expect(list(page).getByRole("link")).toHaveCount(1);
});

test("einen Lauf ansehen und löschen führt zurück zu den Läufen", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.run("2026-03-10T17:00:00Z", 2050, 6200);
  await page.goto(RUNS);
  await list(page).getByRole("link").click();
  await expect(page.getByRole("main")).toContainText("34 Min. · 6,2 km · 5:31 Min. je km · 390 kcal");
  await expect(page.getByRole("link", { name: "Zurück zu Läufe" })).toHaveAttribute("href", RUNS);
  page.on("dialog", (dialog) => dialog.accept());
  await button(page, "Lauf löschen").click();
  await expect(page).toHaveURL(RUNS);
  await expect(page.getByText("Trag deinen ersten Lauf ein")).toBeVisible();
  expect(await own.runs()).toEqual([]);
});

test("bei einer Störung steht keine falsche Summe da, und der andere sieht keine Läufe", async ({ page, request, browser, baseURL }) => {
  const email = await signIn(page);
  const own = await data(request, email);
  await own.run("2026-03-10T17:00:00Z", 2050, 6200);
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signIn(other);
  await other.goto(`${RUNS}?ansicht=jahr&tag=2026-03-10`);
  await expect(sums(other).getByRole("definition").first()).toHaveText("0");
  await expect(list(other)).toHaveCount(0);
  await other.context().close();
  await setBroken(request, email, "workouts");
  await page.goto(RUNS);
  await expect(page.getByText("Deine Summen lassen sich gerade nicht laden.")).toBeVisible();
  await expect(page.getByText("Deine gespeicherten Läufe lassen sich gerade nicht laden.")).toBeVisible();
  await expect(button(page, "Lauf eintragen")).toBeVisible();
});

test("Übungen, eigene Übungen und Fortschritt sind vom dritten Tab aus erreichbar", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.post("training_exercises", { key: "eigen-00000000-0000-4000-8000-0000000000aa-dr-lm-n", name: "Belt Squat" });
  await page.goto(PATH);
  await page.getByRole("navigation", { name: "Ansichten" }).getByRole("link", { name: "Übungen" }).click();
  const all = page.getByRole("list", { name: "Übungen", exact: true });
  await expect(all.getByRole("listitem").first()).toContainText("Belt Squat");
  await expect(all.getByRole("link", { name: "Bankdrücken", exact: true })).toBeVisible();
  await expect(button(page, "Eigene Übung anlegen")).toBeVisible();
  await page.getByRole("link", { name: "Fortschritt" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Fortschritt" })).toBeVisible();
  await page.getByRole("link", { name: "Zurück zu Übungen" }).click();
  await expect(page).toHaveURL(`${PATH}/uebungen`);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`Läufe sind auf kleinen Bildschirmen und mit größter Schrift gut lesbar: ${colorScheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    const own = await data(request, await signIn(page));
    for (let day = 10; day < 13; day++) await own.run(`2026-05-${day}T17:00:00Z`, 7199, day === 12 ? null : 100_000 / 5);
    await page.goto(`${RUNS}?ansicht=jahr&tag=2026-05-05`);
    await expectReadable(page, 15);
  });
}
