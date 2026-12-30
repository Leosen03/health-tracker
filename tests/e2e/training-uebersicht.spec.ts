import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { expectReadable, setBroken, signIn } from "../support/konto";
import { API } from "../support/ports";

// Alles erfunden. Die Bewegung der Figur prüft training.spec.ts.
const calm = { reducedMotion: "reduce" } as const;
test.use({ contextOptions: calm });

const PATH = "/eintragen/training";
const WORKOUT = `${PATH}/workout`;
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const sums = (page: Page) => page.getByRole("region", { name: "Summen" });
const plan = (page: Page, name: string) => page.getByRole("list", { name, exact: true });

async function data(request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const headers = { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` };
  const post = async (path: string, body: object) => {
    const answer = await request.post(`${API}/rest/v1/${path}`, { headers, data: body });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  return {
    post,
    stored: async () => (await (await request.get(`${API}/rest/v1/workouts?select=id`, { headers })).json()).length as number,
    /** Eine Stunde mit einmal Armkreisen und zwei Sätzen Bankdrücken zu acht Wiederholungen. */
    train: (started_at: string, more: object = {}) => post("workouts", {
      id: crypto.randomUUID(), started_at, time_zone: "Europe/Berlin", seconds: 3600, name: "Oberkörper A", program: "gym", goal: "build", kcal: 310,
      sets: [{ exercise: "armkreisen", set: 1, seconds: 45 }, ...[1, 2].map((set) => ({ exercise: "bankdruecken", set, reps: 8, weight: 60 }))], ...more,
    }),
    plan: (name: string, days: string[]) => post("training_plans", { id: crypto.randomUUID(), name, days: days.map((day) => ({ name: day, items: [{ exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 }] })) }),
  };
}

test("Woche, Monat und Jahr: Zeit, Workouts, Sätze und Wiederholungen, ohne Läufe", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  // In Berlin ist es schon Neujahr 2026.
  for (const day of ["2025-12-31T23:30:00Z", "2026-03-10T17:00:00Z", "2026-03-20T17:00:00Z", "2026-05-05T17:00:00Z"]) await own.train(day);
  await own.train("2026-03-11T17:00:00Z", { name: "Lauf", program: "lauf", seconds: 1800, sets: [{ exercise: "laufen", set: 1, seconds: 1800 }] });
  await page.goto(`${PATH}?ansicht=woche&tag=2026-03-15`);
  await expect(page.getByTestId("zeitraum")).toHaveText("9.–15. März 2026");
  const period = page.getByRole("navigation", { name: "Zeitraum" });
  await expect(period.getByRole("link", { name: "Tag", exact: true })).toHaveCount(0);
  await expect(sums(page)).toContainText("Trainingszeit: 1 Stunde");
  await expect(sums(page).getByRole("definition")).toHaveText(["1", "2", /^16/]);
  await period.getByRole("link", { name: "Monat" }).click();
  await expect(sums(page)).toContainText("Trainingszeit: 2 Stunden");
  await expect(sums(page).getByRole("definition")).toHaveText(["2", "4", /^32/]);
  await period.getByRole("link", { name: "Jahr" }).click();
  await expect(sums(page)).toContainText("4:00:00");
  await expect(sums(page).getByRole("definition")).toHaveText(["4", "8", /^64/]);
  await period.getByRole("link", { name: "Voriges Jahr" }).click();
  await expect(sums(page).getByRole("definition")).toHaveText(["0", "0", /^0/]);
  // Der Lauf steht auch nicht bei den letzten Trainings.
  await expect(page.getByRole("list", { name: "Letzte Trainings" }).getByRole("listitem")).toHaveText([/Oberkörper A/, /Oberkörper A/, /Oberkörper A/, /Oberkörper A/]);
});

test("was noch auf dem Gerät wartet, zählt genau einmal, auch wenn nur die Antwort des Servers verloren ging", async ({ page, request, context }) => {
  const own = await data(request, await signIn(page));
  await page.goto(`${PATH}/start?plan=zuhause&tag=1`);
  await button(page, "Los").click();
  await button(page, "Früher fertig").click();
  await context.setOffline(true);
  page.on("dialog", (dialog) => dialog.accept());
  await button(page, "Training beenden").click();
  await expect(page.getByText("Wird gespeichert, sobald du wieder Netz hast.")).toBeVisible();
  // Senden scheitert, die Seite selbst lädt.
  let reaches = false, sent = 0;
  await page.route("**/eintragen/training**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (reaches) await route.fetch();
    await route.abort();
    sent += 1;
  });
  await context.setOffline(false);
  const [list, count] = [page.getByRole("list", { name: "Letzte Trainings" }).getByRole("listitem"), sums(page).getByRole("definition").first()];
  await page.goto(PATH);
  await expect(list).toHaveText([/Wartet/]);
  await expect(count).toHaveText("1");
  // Jetzt kommt das Training an, nur die Antwort nicht.
  reaches = true;
  sent = 0;
  await page.reload();
  await expect.poll(() => sent).toBeGreaterThan(0);
  expect(await own.stored()).toBe(1);
  await page.reload();
  await expect(list).toHaveText([/Wartet/]);
  await expect(count).toHaveText("1");
  await page.unrouteAll({ behavior: "wait" });
  await page.reload();
  await expect(list.getByRole("link")).toHaveCount(1);
  await expect(count).toHaveText("1");
});

test("ohne Trainings: Nullen, ein Hinweis, und ein Workout ist mit zwei Tipps begonnen", async ({ page }) => {
  await signIn(page);
  await page.goto(PATH);
  await expect(sums(page)).toContainText("0:00");
  await expect(page.getByText("Nach deinem ersten Training stehen hier")).toBeVisible();
  await expect(plan(page, "Gym").getByRole("listitem")).toHaveCount(4);
  await expect(plan(page, "Zuhause").getByRole("listitem")).toHaveCount(4);
  await plan(page, "Zuhause").getByRole("link", { name: /^Beine und Gesäß/ }).click();
  await expect(page).toHaveURL(`${WORKOUT}?plan=zuhause&tag=2`);
  await page.getByRole("link", { name: "Training starten" }).click();
  await expect(button(page, "Los")).toBeVisible();
  await page.getByRole("link", { name: "Zurück zu Workout" }).click();
  await page.getByRole("link", { name: "Zurück zu Training" }).click();
  await expect(page).toHaveURL(PATH);
});

test("genau ein Workout ist als Nächstes dran, passend zum Wochentag", async ({ page, request }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T12:00:00+01:00"));
  const own = await data(request, await signIn(page));
  await page.goto(PATH);
  // Mittwoch: Weiter geht es am Donnerstag.
  await expect(page.getByText(/ dran$/)).toHaveText(["Morgen dran"]);
  await expect(plan(page, "Gym").getByRole("link", { name: /Morgen dran/ })).toHaveAccessibleName(/^Oberkörper B/);
  // Der eigene Plan geht vor, die fertigen Programme sind eingeklappt.
  await own.plan("Mein Split", ["Drücken", "Ziehen", "Beine", "Arme"]);
  await page.reload();
  await expect(page.getByText(/ dran$/)).toHaveText(["Morgen dran"]);
  await expect(plan(page, "Mein Split").getByRole("link", { name: /Morgen dran/ })).toHaveAccessibleName(/^Beine/);
  await expect(plan(page, "Gym")).toBeHidden();
  await page.getByText("Fertige Programme").click();
  await expect(plan(page, "Gym")).toBeVisible();
});

test("Tage und Ziel im Menü eines Workouts ändern, auch wenn seine Zeile dabei verschwindet", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await page.goto(PATH);
  await button(page, "Plan anpassen, Unterkörper B").click();
  const sheet = page.getByRole("dialog", { name: "Gym" });
  await sheet.getByRole("radio", { name: "Abnehmen" }).check();
  for (const day of ["Donnerstag", "Freitag"]) await sheet.getByRole("checkbox", { name: day }).uncheck();
  await expect(sheet).toContainText("für den ganzen Körper");
  await sheet.getByRole("button", { name: "Schließen" }).click();
  await expect(sheet).toBeHidden();
  await expect(plan(page, "Gym").getByRole("link")).toHaveText([/Ganzer Körper A/, /Ganzer Körper B/]);
  await expect(button(page, "Erstellen")).toBeFocused();
  await page.reload();
  await expect(plan(page, "Gym").getByRole("listitem")).toHaveCount(2);

  await own.plan("Mein Split", ["Drücken"]);
  await page.reload();
  await button(page, "Plan anpassen, Drücken").click();
  await expect(page.getByRole("dialog", { name: "Mein Split" }).getByRole("radio")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page, "Plan anpassen, Drücken")).toBeFocused();
  await button(page, "Plan anpassen, Drücken").click();
  await page.getByRole("link", { name: "Plan bearbeiten" }).click();
  await expect(page.getByLabel("Name des Plans")).toHaveValue("Mein Split");
});

test("alte Links mit Plan und Tag führen zum richtigen Workout", async ({ page }) => {
  await signIn(page);
  const answer = await page.request.get(`${PATH}?plan=zuhause&tag=3`, { maxRedirects: 0 });
  expect(answer.status()).toBe(307);
  expect(answer.headers().location).toMatch(/\/eintragen\/training\/workout\?plan=zuhause&tag=3$/);
  await page.goto(`${PATH}?plan=zuhause&tag=3`);
  await expect(page.getByRole("heading", { level: 2, name: "Rücken und Arme" })).toBeVisible();
  // Der Zeitraum benutzt ebenfalls „tag“ und bleibt auf der Übersicht.
  await page.goto(`${PATH}?ansicht=jahr&tag=2026-03-15`);
  await expect(page.getByTestId("zeitraum")).toHaveText("2026");
});

test("Server und Gerät schreiben dieselben Texte, sonst ginge ein früher Tipp verloren", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.train("2025-12-30T17:00:00Z");
  await own.train("2025-12-31T17:00:00Z", { name: "Lauf", program: "lauf", distance_m: 6200, sets: [{ exercise: "laufen", set: 1, seconds: 3600 }] });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Wochen über einen Monat und über ein Jahr hinweg.
  for (const path of [PATH, `${PATH}/laeufe`]) for (const day of ["2025-12-31", "2026-07-01"]) {
    await page.goto(`${path}?ansicht=woche&tag=${day}`, { waitUntil: "networkidle" });
    expect(errors, `${path} ${day}`).toEqual([]);
  }
});

test("bei einer Störung steht keine falsche Summe da, und die Programme gehen weiter", async ({ page, request }) => {
  const email = await signIn(page);
  await setBroken(request, email, "workouts");
  await page.goto(PATH);
  await expect(page.getByText("Deine Summen lassen sich gerade nicht laden.")).toBeVisible();
  await expect(sums(page)).toHaveCount(0);
  // Ohne die eigenen Pläne wäre es womöglich das falsche Training.
  await setBroken(request, email, "training_plans");
  await page.reload();
  await expect(page.getByText("Deine eigenen Pläne lassen sich gerade nicht laden.")).toBeVisible();
  await expect(page.getByText(/ dran$/)).toHaveCount(0);
  await plan(page, "Gym").getByRole("link", { name: /^Oberkörper A/ }).click();
  // Der Server versucht es vier Sekunden lang. Der Platzhalter steht vorher da.
  await expect(page.getByRole("heading", { level: 1, name: "Workout" })).toBeVisible({ timeout: 2_000 });
  await expect(page.getByRole("link", { name: "Training starten" })).toBeVisible({ timeout: 10_000 });
});

test("die Bilder der Muskeln sind gezeichnet, ohne Grafikkarte erscheint die einfache Figur", async ({ page, browserName }) => {
  await signIn(page);
  if (browserName === "chromium") {
    await page.goto(PATH);
    await expect(plan(page, "Gym").locator("canvas[data-drawn]")).toHaveCount(4);
  }
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto(PATH);
  await expect(plan(page, "Gym").locator("svg line[data-hot]").first()).toBeVisible();
  await expect(page.locator("canvas[data-drawn]")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar auf kleinen Bildschirmen und mit größter Schrift: ${colorScheme}`, async ({ page, request }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    const own = await data(request, await signIn(page));
    // Zusammen über 100 Stunden, mehr Stellen gibt es kaum.
    for (let day = 10; day < 19; day++) await own.train(`2026-05-${day}T06:00:00Z`, { seconds: 43_199 });
    await own.plan("Der ganz lange Name eines eigenen Plans", ["Oberkörper mit Donaudampfschifffahrt"]);
    await page.goto(`${PATH}?ansicht=jahr&tag=2026-05-05`);
    await expect(sums(page)).toContainText("107:59:51");
    await page.getByText("Fertige Programme").click();
    await expectReadable(page, 40);
  });
}
