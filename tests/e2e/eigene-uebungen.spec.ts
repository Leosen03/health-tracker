import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { expectReadable, signIn } from "../support/konto";
import { API } from "../support/ports";

const calm = { reducedMotion: "reduce" } as const;
test.use({ contextOptions: calm });

const PATH = "/eintragen/training";
const KEY = "eigen-00000000-0000-4000-8000-0000000000aa-dr-lm-n";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function data(request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const headers = { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` };
  const post = async (path: string, body: object) => {
    const answer = await request.post(`${API}/rest/v1/${path}`, { headers, data: body });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  return {
    post, read: async (path: string) => (await request.get(`${API}/rest/v1/${path}`, { headers })).json(),
    train: (ago: number, weight: number) => post("workouts", {
      id: crypto.randomUUID(), started_at: new Date(Date.now() - ago * 86_400_000).toISOString(), time_zone: "Europe/Berlin", seconds: 2700, name: "Beine", program: "eigen", goal: "build", kcal: 280, sets: [1, 2, 3].map((set) => ({ exercise: KEY, set, reps: 12, weight })),
    }),
  };
}

test("im Plan eine eigene Übung anlegen, damit trainieren und sie überall wiederfinden", async ({ page, request }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  await page.goto(`${PATH}/plan/neu`);
  await page.getByLabel("Name des Plans").fill("Mein Split");
  await button(page, "Übung hinzufügen").click();
  const sheet = page.getByRole("dialog", { name: "Übung hinzufügen" });
  // Was die Suche nicht kennt, steht gleich als Name da.
  await sheet.getByRole("searchbox").fill("Belt Squat");
  await expect(sheet.getByRole("status")).toHaveText("0 Übungen");
  await sheet.getByRole("button", { name: "Eigene Übung anlegen" }).click();
  await expect(sheet.getByLabel("Name der Übung")).toHaveValue("Belt Squat");
  await sheet.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Wähl mindestens einen Muskel");
  await sheet.getByRole("group", { name: "Hauptmuskeln" }).getByRole("checkbox", { name: "Oberschenkel vorn" }).check();
  await sheet.getByRole("button", { name: "Übung anlegen" }).dblclick();
  await expect(sheet.getByRole("status")).toHaveText("Belt Squat ist drin.");
  await sheet.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByRole("list", { name: "Übungen im Training" }).getByRole("listitem")).toHaveText([/Belt Squat/]);
  await button(page, "Plan speichern").click();
  await expect(page.getByRole("radio", { name: "Mein Split" })).toBeChecked();
  expect(await own.read("training_exercises?select=name,hidden")).toEqual([{ name: "Belt Squat", hidden: false }]);

  await page.getByRole("link", { name: "Training starten" }).click();
  await expect(page.getByRole("main")).toContainText("Es geht los mit: Belt Squat");
  await button(page, "Los").click();
  await expect(page.getByRole("heading", { name: "Belt Squat", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "So geht es" })).toHaveCount(0);
  page.on("dialog", (dialog) => dialog.accept());
  await button(page, "Satz geschafft").click();
  await button(page, "Training beenden").click();
  await expect(page.getByText("Training gespeichert.")).toBeVisible();
  const [{ id }] = await own.read("workouts?select=id");
  await page.goto(`${PATH}/verlauf/${id}`);
  await expect(page.getByRole("list", { name: "Sätze" })).toContainText("Belt Squat");
});

test("Übungsliste: anlegen, Fortschritt sehen, umbenennen, aus der Liste nehmen", async ({ page, request }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  await page.goto(`${PATH}/uebungen`);
  await button(page, "Eigene Übung anlegen").click();
  const sheet = page.getByRole("dialog", { name: "Eigene Übung" });
  await sheet.getByLabel("Name der Übung").fill("Bankdrücken");
  await sheet.getByRole("checkbox", { name: "Brust" }).check();
  await sheet.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(sheet.getByRole("alert")).toContainText("gibt es schon");
  await sheet.getByLabel("Name der Übung").fill("Schlitten schieben");
  await sheet.getByRole("radio", { name: "Zeit" }).check();
  await sheet.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Schlitten schieben" })).toBeVisible();
  await expect(page).toHaveTitle("Schlitten schieben – Health Tracker");

  await own.post("training_exercises", { key: KEY, name: "Belt Squat" });
  for (const [ago, weight] of [[9, 60], [5, 65], [2, 70]] as const) await own.train(ago, weight);
  await page.goto(`${PATH}/fortschritt`);
  await expect(page.getByRole("main")).toContainText("Belt Squat");
  await page.goto(`${PATH}/uebungen/${KEY}`);
  await expect(page.getByRole("region", { name: "Dein Fortschritt" })).toContainText("70 kg");
  await button(page, "Umbenennen").click();
  const rename = page.getByRole("dialog", { name: "Umbenennen" });
  await rename.getByLabel("Name der Übung").fill("bankdrücken");
  await rename.getByRole("button", { name: "Speichern" }).click();
  await expect(rename.getByRole("alert")).toContainText("gibt es schon");
  await rename.getByLabel("Name der Übung").fill("Gürtel-Kniebeuge");
  await rename.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gürtel-Kniebeuge" })).toBeVisible();

  page.on("dialog", (dialog) => dialog.accept());
  await button(page, "Aus der Liste nehmen").click();
  await expect(page).toHaveURL(`${PATH}/uebungen`);
  await page.getByRole("searchbox").fill("Gürtel");
  await expect(page.getByRole("status")).toHaveText("0 Übungen");
  // Der Verlauf kennt sie weiter.
  await page.goto(`${PATH}/fortschritt`);
  await expect(page.getByRole("main")).toContainText("Gürtel-Kniebeuge");
  await page.goto(`${PATH}/uebungen/${KEY}`);
  await expect(page.getByRole("main")).toContainText("Steht nicht mehr in deiner Übungsliste");
  await button(page, "Wieder in die Liste").click();
  await expect(button(page, "Aus der Liste nehmen")).toBeVisible();
  expect(await own.read("training_exercises?select=hidden&name=eq.G%C3%BCrtel-Kniebeuge")).toEqual([{ hidden: false }]);
});

test("was sich im Entwurf ändert, während eine eigene Übung gespeichert wird, bleibt", async ({ page }) => {
  await signIn(page);
  await page.goto(`${PATH}/plan/neu`, { waitUntil: "networkidle" });
  await button(page, "Übung hinzufügen").click();
  const sheet = page.getByRole("dialog", { name: "Übung hinzufügen" });
  await button(page, "Eigene Übung anlegen").click();
  await sheet.getByLabel("Name der Übung").fill("Belt Squat");
  await sheet.getByRole("group", { name: "Hauptmuskeln" }).getByRole("checkbox", { name: "Gesäß" }).check();
  let go = () => {};
  const held = new Promise<void>((resolve) => { go = resolve; });
  await page.route("**/plan/neu", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await sheet.getByRole("button", { name: "Übung anlegen" }).click();
  await sheet.getByRole("button", { name: "Schließen" }).click();
  // Das Blatt gibt den Fokus einen Moment nach dem Schließen zurück. Der Test wäre schneller als jeder Mensch, und sein Text landete auf dem Knopf.
  await expect(button(page, "Übung hinzufügen")).toBeFocused();
  await page.getByLabel("Name des Plans").fill("Inzwischen benannt");
  go();
  await expect(page.getByRole("list", { name: "Übungen im Training" }).getByRole("listitem")).toHaveText([/Belt Squat/]);
  await expect(page.getByLabel("Name des Plans")).toHaveValue("Inzwischen benannt");
});

test("ohne Verbindung geht beim Anlegen nichts verloren, und fremde Übungen bleiben unsichtbar", async ({ page, request, context, browser, baseURL }) => {
  const own = await data(request, await signIn(page));
  await page.goto(`${PATH}/uebungen`, { waitUntil: "networkidle" });
  await button(page, "Eigene Übung anlegen").click();
  const sheet = page.getByRole("dialog", { name: "Eigene Übung" });
  await sheet.getByLabel("Name der Übung").fill("Belt Squat");
  await sheet.getByRole("checkbox", { name: "Gesäß" }).check();
  await context.setOffline(true);
  await sheet.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Keine Verbindung");
  await context.setOffline(false);
  await sheet.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Belt Squat" })).toBeVisible();
  const [{ key }, ...more] = await own.read("training_exercises?select=key");
  expect(more).toEqual([]);

  const other = await (await browser.newContext({ baseURL, ...calm })).newPage();
  await signIn(other);
  expect((await other.goto(`${PATH}/uebungen/${key}`))!.status()).toBe(404);
  await other.goto(`${PATH}/uebungen`, { waitUntil: "networkidle" });
  await other.getByRole("searchbox").fill("Belt Squat");
  await expect(other.getByRole("status")).toHaveText("0 Übungen");
  await other.context().close();
});

test("lassen sich die Namen nicht laden, geht das Training trotzdem", async ({ page, request }) => {
  const email = await signIn(page);
  const own = await data(request, email);
  await own.post("training_exercises", { key: KEY, name: "Belt Squat" });
  await own.post("training_plans", { id: crypto.randomUUID(), name: "Mein Split", days: [{ name: "Beine", items: [{ exercise: KEY, sets: 3, from: 8, to: 12, rest: 90 }] }] });
  await request.post(`${API}/auth/v1/stoerung`, { data: { email, broken: "training_exercises" } });
  await page.goto(`${PATH}/workout`);
  await expect(page.getByRole("radio", { name: "Mein Split" })).toBeChecked({ timeout: 10_000 });
  await expect(page.getByRole("link", { name: /Eigene Übung/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Training starten" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar auf kleinen Bildschirmen und mit größter Schrift: ${colorScheme}`, async ({ page, request }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    const own = await data(request, await signIn(page));
    await own.post("training_exercises", { key: KEY, name: "Belt Squat an der ganz langen Maschine" });
    await page.goto(`${PATH}/uebungen/${KEY}`);
    await expectReadable(page, 10);
    await page.goto(`${PATH}/plan/neu`);
    await button(page, "Übung hinzufügen").click();
    await button(page, "Eigene Übung anlegen").click();
    await page.getByText("Muskeln, die mithelfen").click();
    await expectReadable(page, 40);
  });
}

test("eine neue Übung steht gleich in der Liste, auch wenn der Trainingsbereich vorgeladen war", async ({ page }) => {
  await signIn(page);
  await page.goto("/trends", { waitUntil: "networkidle" });
  await page.locator(`a[href="${PATH}"]:visible`).last().click();
  await page.locator(`a[href="${PATH}/uebungen"]:visible`).first().click();
  await button(page, "Eigene Übung anlegen").click();
  const sheet = page.getByRole("dialog", { name: "Eigene Übung" });
  await sheet.getByLabel("Name der Übung").fill("Belt Squat");
  await sheet.getByRole("checkbox", { name: "Brust" }).check();
  await sheet.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Belt Squat" })).toBeVisible();
  await page.getByRole("link", { name: "Zurück zu Training" }).or(page.getByRole("link", { name: "Zurück zu Übungen" })).click();
  await page.getByRole("searchbox").fill("Belt Squat");
  await expect(page.getByRole("status")).toHaveText("1 Übung");
});
