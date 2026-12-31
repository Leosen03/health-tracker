import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { expectReadable, setBroken, signIn } from "../support/konto";
import { API } from "../support/ports";

// Ohne Grafikkarte dauert jedes Bild der Muskelfigur lange, und die Glut braucht viele. Die Bewegung prüft training.spec.ts.
const calm = { reducedMotion: "reduce" } as const;
test.use({ contextOptions: calm });

const PATH = "/eintragen/training";
/** Der Aufbau eines Trainingstags mit Plan, Tagen und Ziel. */
const WORKOUT = `${PATH}/workout`;
const DAY = 86_400_000;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const tile = (page: Page, name: string) => page.getByRole("list", { name: "Auf einen Blick" }).getByRole("listitem").filter({ hasText: name });

/** Legt Daten mit der Anmeldung der Person an. Alles erfunden. */
async function data(request: APIRequestContext, email: string) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const headers = { apikey: "sb_publishable_test", authorization: `Bearer ${session.access_token}` };
  const post = async (path: string, body: object) => {
    const answer = await request.post(`${API}/rest/v1/${path}`, { headers, data: body });
    expect(answer.ok(), await answer.text()).toBe(true);
  };
  const read = async (path: string) => (await request.get(`${API}/rest/v1/${path}`, { headers })).json();
  return {
    post, read, headers: async () => headers,
    body: async () => { await post("weight_profile", { height: 180, age: 30, goal: 78, goal_is_normal: false }); await post("weight_entries", { day: new Date(Date.now() - DAY).toISOString().slice(0, 10), weight: 80 }); },
    /** Bankdrücken vor so vielen Tagen, vier Sätze mit gleichen Wiederholungen. */
    bench: (ago: number, weight: number, reps: number) => post("workouts", {
      id: crypto.randomUUID(), started_at: new Date(Date.now() - ago * DAY - 60_000).toISOString(), time_zone: "Europe/Berlin", seconds: 3600, name: "Oberkörper A", program: "gym", goal: "build", kcal: 300,
      sets: [1, 2, 3, 4].map((set) => ({ exercise: "bankdruecken", set, reps, weight })),
    }),
  };
}

test("einen Plan selbst bauen: suchen, einstellen, sortieren, neu laden, speichern und danach trainieren", async ({ page, request }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  await page.goto(`${WORKOUT}?plan=gym&tag=1`);
  await button(page, "Neuer Plan").click();
  await page.getByRole("link", { name: "Selbst zusammenstellen" }).click();
  await button(page, "Plan speichern").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Gib dem Plan einen Namen");
  await page.getByLabel("Name des Plans").fill("Mein Split");
  await button(page, "Plan speichern").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("„Tag 1“ hat noch keine Übung.");

  await button(page, "Übung hinzufügen").click();
  const picker = page.getByRole("dialog", { name: "Übung hinzufügen" });
  for (const name of ["Bankdrücken", "Armkreisen", "Latzug"]) {
    await picker.getByRole("searchbox").fill(name);
    await picker.getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
    await expect(picker.getByRole("status")).toContainText("ist drin");
  }
  await expect(picker.getByRole("button", { name: /^Latzug/ }).first()).toContainText("Schon im Training");
  await picker.getByRole("button", { name: "Schließen" }).click();
  const rows = page.getByRole("list", { name: "Übungen im Training" }).getByRole("listitem");
  // Aufwärmen steht vorn, egal wann es dazukam.
  await expect(rows).toHaveText([/Armkreisen/, /Bankdrücken/, /Latzug/]);

  await rows.nth(1).getByRole("button").first().click();
  const sheet = page.getByRole("dialog", { name: "Bankdrücken" });
  await sheet.getByRole("button", { name: "Sätze: mehr" }).click();
  for (let count = 0; count < 5; count++) await sheet.getByRole("button", { name: "Wiederholungen bis: weniger" }).click();
  await sheet.getByRole("button", { name: "Schließen" }).click();
  await expect(rows.nth(1)).toContainText("4 × 7, Pause 1:30");

  await button(page, "Reihenfolge ändern").click();
  await button(page, "Latzug: früher").click();
  await button(page, "Fertig sortiert").click();
  await expect(rows).toHaveText([/Armkreisen/, /Latzug/, /Bankdrücken/]);

  await page.reload();
  await expect(page.getByLabel("Name des Plans")).toHaveValue("Mein Split");
  await expect(rows).toHaveCount(3);
  await button(page, "Plan speichern").click();
  await expect(page.getByRole("radio", { name: "Mein Split" })).toBeChecked();
  await expect(page.getByRole("link", { name: /^\d*Latzug/ })).toBeVisible();
  const [stored, ...others] = await own.read("training_plans?select=name,days");
  expect(others).toEqual([]);
  expect(stored.days[0].items.map((item: { exercise: string }) => item.exercise)).toEqual(["armkreisen", "latzug", "bankdruecken"]);

  // Der eigene Plan ist jetzt der Standard. Eine Übung führt hin und zurück.
  await page.goto(WORKOUT);
  await expect(page.getByRole("radio", { name: "Mein Split" })).toBeChecked();
  await page.getByRole("link", { name: /^\d*Latzug/ }).click();
  await page.getByRole("link", { name: "Zurück zu Workout" }).click();
  await expect(page.getByRole("radio", { name: "Mein Split" })).toBeChecked();

  // Mitten im Training ändert sich der Plan auf einem anderen Gerät: Das laufende Training bleibt, wie es begann.
  await page.getByRole("link", { name: "Training starten" }).click();
  await button(page, "Los").click();
  await button(page, "Früher fertig").click();
  await expect(heading(page, "Latzug")).toBeVisible();
  await page.context().request.patch(`${API}/rest/v1/training_plans?name=eq.Mein%20Split`, { headers: await own.headers(), data: { days: [{ name: "Neu", items: [{ exercise: "kniebeuge", sets: 1, from: 5, to: 5, rest: 0 }] }] } });
  await page.reload();
  await expect(heading(page, "Latzug")).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  await button(page, "Pause beenden").click();
  await button(page, "Satz geschafft").click();
  await button(page, "Training beenden").click();
  await expect(page.getByText("Training gespeichert.")).toBeVisible();
  expect(await own.read("workouts?select=name,program")).toEqual([{ name: "Tag 1", program: "eigen" }]);
});

test("ein fertiges Programm kopieren, ändern und wieder löschen, und der andere sieht es nicht", async ({ page, request, browser, baseURL }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  await page.goto(`${PATH}/plan/neu`);
  await button(page, "Gym").click();
  await page.getByRole("radio", { name: "Unterkörper B" }).check();
  await expect(page.getByLabel("Name dieses Trainings")).toHaveValue("Unterkörper B");
  page.on("dialog", (dialog) => dialog.accept());
  await button(page, "Training entfernen").click();
  await expect(page.getByRole("group", { name: "Trainings" }).getByRole("radio")).toHaveCount(3);
  await button(page, "Plan speichern").click();
  await expect(page.getByRole("radio", { name: "Mein Gym-Plan" })).toBeChecked();
  const [{ id }] = await own.read("training_plans?select=id");

  const other = await (await browser.newContext({ baseURL, ...calm })).newPage();
  await signIn(other);
  expect((await other.goto(`${PATH}/plan/${id}`))!.status()).toBe(404);
  await other.goto(WORKOUT);
  await expect(other.getByRole("radio", { name: "Gym", exact: true })).toBeChecked();
  await expect(other.getByRole("radio", { name: "Mein Gym-Plan" })).toHaveCount(0);
  await other.context().close();

  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await page.getByLabel("Name des Plans").fill("Umbenannt");
  await button(page, "Verwerfen").click();
  await expect(page.getByLabel("Name des Plans")).toHaveValue("Mein Gym-Plan");
  await button(page, "Plan löschen").click();
  await expect(page.getByRole("radio", { name: "Gym", exact: true })).toBeChecked();
  expect(await own.read("training_plans?select=id")).toEqual([]);
});

test("Vorschlag: Ziel ändert Kalorien und Plan, ein altes Kalorienziel wird nur mit Häkchen ersetzt", async ({ page, request }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  await own.body();
  await own.post("nutrition_goals", { kcal: 2222, water: 2000 });
  await page.goto(WORKOUT);
  await button(page, "Neuer Plan").click();
  await page.getByRole("link", { name: "Vorschlagen lassen" }).click();
  const main = page.getByRole("main");
  const kcal = async () => Number((await page.getByText(/^[\d.]+ kcal am Tag$/).innerText()).replace(/\D/g, ""));
  await page.getByRole("radio", { name: "Muskeln aufbauen" }).check();
  const build = await kcal();
  await page.getByRole("radio", { name: "Halten" }).check();
  const keep = await kcal();
  await page.getByRole("radio", { name: "Abnehmen" }).check();
  const lose = await kcal();
  expect(build).toBeGreaterThan(keep);
  expect(keep).toBeGreaterThan(lose);
  await expect(main).toContainText("Etwa 500 kcal weniger");
  await page.getByRole("radio", { name: "Zuhause, ohne Geräte" }).check();
  await expect(main).toContainText("Läufe pro Woche");
  const eat = page.getByRole("switch", { name: "Für die Ernährung übernehmen" });
  await expect(eat).not.toBeChecked();
  await expect(main).toContainText("Ersetzt dein Ziel von 2.222 kcal");
  await button(page, "Plan übernehmen").click();
  await expect(page.getByRole("radio", { name: "Abnehmen, 4-mal pro Woche" })).toBeChecked();
  expect(await own.read("nutrition_goals?select=kcal,water")).toEqual([{ kcal: 2222, water: 2000 }]);
  expect(await own.read("training_goals?select=goal,runs,run_minutes")).toEqual([{ goal: "lose", runs: 2, run_minutes: 20 }]);
  await expect(tile(page, "Läufe")).toContainText("0 von 2");

  await page.goto(`${PATH}/vorschlag`);
  await expect(page.getByRole("radio", { name: "Abnehmen" })).toBeChecked();
  const again = await kcal();
  await eat.check();
  await button(page, "Plan übernehmen").click();
  await expect(tile(page, "Läufe")).toBeVisible();
  expect(await own.read("nutrition_goals?select=kcal,water")).toEqual([{ kcal: again, water: 2000 }]);
});

test("ohne Gewicht gibt es kein erfundenes Kalorienziel, der Plan geht trotzdem", async ({ page }) => {
  await signIn(page);
  await page.goto(`${PATH}/vorschlag`);
  await expect(page.getByRole("main")).toContainText("Für dein Kalorienziel fehlen noch Gewicht, Größe und Alter.");
  await expect(page.getByRole("switch", { name: "Für die Ernährung übernehmen" })).toHaveCount(0);
  await button(page, "Plan übernehmen").click();
  await expect(page.getByRole("radio", { name: "Aufbau, 4-mal pro Woche" })).toBeChecked();
  // Was unter Ernährung oder Heute steht, steht hier nicht noch einmal.
  await expect(tile(page, "Trainings")).toBeVisible();
  for (const name of ["Kalorien", "Eiweiß", "Kohlenhydrate", "Körpergewicht", "Schritte"]) await expect(tile(page, name)).toHaveCount(0);
});

test("Gewicht ohne Größe und Alter: erst danach gibt es ein Kalorienziel", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.post("weight_entries", { day: new Date(Date.now() - DAY).toISOString().slice(0, 10), weight: 100 });
  await page.goto(`${PATH}/vorschlag`);
  const main = page.getByRole("main");
  await expect(main).toContainText("Für dein Kalorienziel fehlen noch Größe und Alter.");
  await button(page, "Kalorien anzeigen").click();
  const sheet = page.getByRole("dialog", { name: "Für deine Kalorien" });
  await expect(sheet.getByLabel("Gewicht in kg")).toHaveCount(0);
  await sheet.getByLabel("Größe in cm").fill("180");
  await sheet.getByLabel("Alter in Jahren").fill("35");
  await sheet.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/^[\d.]+ kcal am Tag$/)).toBeVisible();
});

test("fällt der laufende Tag aus dem Plan, geht das Training trotzdem weiter", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  const id = crypto.randomUUID();
  const days = ["Eins", "Zwei"].map((name) => ({ name, items: [{ exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 }] }));
  await own.post("training_plans", { id, name: "Mein Split", days });
  await page.goto(`${PATH}/start?plan=${id}&tag=2`);
  await button(page, "Los").click();
  await button(page, "Satz geschafft").click();
  await expect(page.getByRole("timer")).toContainText("Pause");
  await request.patch(`${API}/rest/v1/training_plans?id=eq.${id}`, { headers: await own.headers(), data: { days: days.slice(0, 1) } });
  await page.reload();
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Satz 2 von 3");
});

test("die Übungsseite empfiehlt dasselbe wie die Trainingsseite, auch mit anderem Ziel", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.post("training_goals", { goal: "lose", steps: 8000, runs: null, run_minutes: null });
  await own.bench(3, 60, 8);
  await page.goto(`${WORKOUT}?plan=gym&tag=1`);
  await expect(tile(page, "Bankdrücken")).toContainText(/Nächstes Mal: 60 kg \d × \d+ Wdh\./);
  await tile(page, "Bankdrücken").getByRole("link").click();
  await expect(page.getByText("Nächstes Mal")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("2,5 kg mehr");
  await page.getByRole("link", { name: "Zurück zu Workout" }).click();
  await expect(page.getByRole("radio", { name: "Gym", exact: true })).toBeChecked();
});

test("Fortschritt: 90 und 365 Tage, der Trend, die Kurve und die Empfehlung im Training", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await page.goto(`${PATH}/fortschritt`);
  await expect(page.getByRole("main")).toContainText("Noch kein Verlauf");
  // Lange her: steht nur im Jahr. Danach geht es bergauf, zuletzt alle Sätze mit der oberen Zahl.
  for (const [ago, weight, reps] of [[200, 40, 8], [30, 55, 8], [20, 57.5, 8], [10, 57.5, 8], [3, 60, 8]] as const) await own.bench(ago, weight, reps);
  await page.reload();
  const row = page.getByRole("list", { name: "Übungen" }).getByRole("listitem");
  await expect(row).toContainText("4 Trainings");
  await expect(row).toContainText("60 kg");
  await expect(row).toContainText("Steigt, +");
  await expect(heading(page, "1 von 1 Übungen steigen")).toBeVisible();
  await page.getByRole("radio", { name: "365 Tage" }).check();
  await expect(row).toContainText("5 Trainings");
  await row.getByRole("link").click();
  await expect(page.getByRole("main")).toContainText(/62,5 kg, 2,5 kg mehr\s*\d × 6 Wdh\./);
  await expect(page.getByRole("main")).toContainText("Geschätztes Maximum");
  await page.getByRole("radio", { name: "Gewicht" }).check();
  await page.getByRole("radio", { name: "365 Tage" }).check();
  await page.getByText("Als Tabelle").click();
  await expect(page.getByRole("row")).toHaveCount(6);
  await expect(page.getByRole("row").last()).toContainText("40,0 kg");

  await page.goto(`${WORKOUT}?plan=gym&tag=1`);
  await expect(tile(page, "Bankdrücken")).toContainText("Nächstes Mal: 62,5 kg, 2,5 kg mehr 4 × 6 Wdh.");
  await expect(page.getByRole("link", { name: /4 × 6–8/ })).toContainText("62,5 kg, 2,5 kg mehr");

  // Im Training gilt das neue Gewicht erst nach einem Tipp.
  await page.goto(`${PATH}/start?plan=gym&tag=1`);
  await button(page, "Los").click();
  for (const name of ["Früher fertig", "Pause beenden", "Früher fertig", "Pause beenden"]) await button(page, name).click();
  await expect(page.getByRole("main")).toContainText("Zuletzt 8 × 60 kg");
  await expect(page.getByRole("button", { name: "62,5 kg nehmen" })).toContainText("2,5 kg mehr als zuletzt, Ziel 6 Wdh.");
  await page.getByRole("button", { name: "62,5 kg nehmen" }).click();
  await expect(page.getByRole("main")).toContainText("Heute 62,5 kg, Ziel 6 Wdh.");
  await button(page, "Satz geschafft").click();
  const entry = page.getByRole("group", { name: /^Geschafft: Bankdrücken/ });
  await expect(entry.getByLabel("Gewicht", { exact: true })).toHaveValue("62,5");
  await expect(entry.getByLabel("Wiederholungen", { exact: true })).toHaveValue("6");
  await button(page, "Pause beenden").click();
  await button(page, "Satz geschafft").click();
  await expect(entry.getByLabel("Gewicht", { exact: true })).toHaveValue("62,5");
});

test("Fortschritt: Muskeln je Woche, Bestleistungen und der Moment nach einem Rekord", async ({ page, request }) => {
  test.slow();
  const own = await data(request, await signIn(page));
  for (const [ago, weight] of [[400, 90], [21, 60], [14, 62.5]] as const) await own.bench(ago, weight, 8);
  const plan = crypto.randomUUID();
  await own.post("training_plans", { id: plan, name: "Kurz", days: JSON.stringify([{ name: "Kurz", items: [{ exercise: "bankdruecken", sets: 2, from: 5, to: 8, rest: 60 }] }]) });
  await page.goto(`${PATH}/fortschritt`);
  const weeks = page.getByRole("region", { name: "Muskeln je Woche" });
  // Die laufende Woche ist leer, deshalb steht die letzte mit Training da.
  await expect(weeks).toContainText("4 Sätze");
  const slider = weeks.getByRole("slider", { name: "Woche" });
  await slider.press("End");
  await expect(weeks).toContainText("Diese Woche0 Sätze");
  await slider.press("ArrowLeft");
  await slider.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", /4 Sätze$/);
  const muscles = page.getByRole("list", { name: "Muskeln" });
  await expect(muscles.getByRole("listitem")).toHaveCount(5);
  await muscles.getByRole("button", { name: /^Trizeps/ }).click();
  await expect(weeks).toContainText(/^Trizeps, .*2 Sätze/);
  await button(page, "Alle 16 Muskeln").click();
  await expect(muscles.getByRole("listitem")).toHaveCount(16);
  // Der Rekord von vor über einem Jahr zählt weiter.
  await expect(page.getByRole("region", { name: "Bestleistungen" })).toContainText("90 kg × 8");

  const train = async (weight: string) => {
    await page.goto(`${PATH}/start?plan=${plan}&tag=1`);
    await button(page, "Los").click();
    await button(page, "Satz geschafft").click();
    await page.getByLabel("Gewicht", { exact: true }).fill(weight);
    await page.getByLabel("Wiederholungen", { exact: true }).fill("8");
    await button(page, "Pause beenden").click();
    await button(page, "Satz geschafft").click();
    await button(page, "Training abschließen").click();
  };
  // Besser als zuletzt, aber nicht besser als je zuvor.
  await train("70");
  await expect(heading(page, "Geschafft!")).toBeVisible();
  await page.getByRole("link", { name: "Fertig", exact: true }).click();
  // Erst wenn die Seite wirklich steht, sonst bricht der Wechsel den nächsten Aufruf ab.
  await expect(page.getByRole("link", { name: "Training starten" })).toBeVisible();
  await train("95");
  await expect(heading(page, "Neue Bestleistung")).toBeFocused();
  const party = page.getByRole("region", { name: "Neue Bestleistung" });
  await expect(party).toContainText("95 kg × 8");
  await expect(party).toContainText("6,3 kg mehr als vorher");
  await button(page, "Weiter").click();
  await expect(heading(page, "Geschafft!")).toBeVisible();
  // Einmal feiern reicht, auch nach dem Neuladen.
  await page.reload();
  await expect(heading(page, "Geschafft!")).toBeVisible();
});

test("der letzte Satz wird abgefragt, und auch wer dabei die Seite verlässt, verliert nichts", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  const plan = crypto.randomUUID();
  await own.bench(7, 60, 8);
  await own.post("training_plans", { id: plan, name: "Kurz", days: JSON.stringify([{ name: "Kurz", items: [{ exercise: "bankdruecken", sets: 1, from: 5, to: 8, rest: 60 }] }]) });
  await page.goto(`${PATH}/start?plan=${plan}&tag=1`);
  await button(page, "Los").click();
  await button(page, "Satz geschafft").click();
  await expect(heading(page, "Stimmt das so?")).toBeFocused();
  // Vorausgefüllt wie zuletzt. Geschafft waren heute weniger, also gibt es auch keinen Rekord.
  const reps = page.getByLabel("Wiederholungen", { exact: true });
  await expect(reps).toHaveValue("8");
  await reps.fill("6");
  await page.reload();
  await expect(heading(page, "Geschafft!")).toBeVisible();
  await expect(page.getByText("Training gespeichert.")).toBeVisible();
  const saved = await own.read("workouts?select=sets&order=started_at.desc");
  expect(saved).toHaveLength(2);
  expect(saved[0].sets).toEqual([{ exercise: "bankdruecken", set: 1, reps: 6, weight: 60 }]);
});

test("Fortschritt: wer über die Säulen zieht, wechselt die Woche", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await own.bench(14, 60, 8);
  await page.goto(`${PATH}/fortschritt`);
  const slider = page.getByRole("slider", { name: "Woche" });
  const before = await slider.getAttribute("aria-valuetext");
  // In die Mitte, damit die Leiste unten nichts verdeckt.
  await slider.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width - 4, box.y + 20);
  await page.mouse.down();
  // Aufsetzen allein wählt noch nichts, sonst verstellt jedes Rollen die Woche.
  await expect(slider).toHaveAttribute("aria-valuetext", before!);
  await page.mouse.move(box.x + 4, box.y + 20, { steps: 4 });
  await page.mouse.up();
  await expect(slider).toHaveValue("0");
});

test("Belastung: Trainingszeit je Woche neben der Erholung", async ({ page, request }) => {
  const own = await data(request, await signIn(page));
  await page.goto(`${PATH}/belastung`);
  await expect(page.getByRole("main")).toContainText("Kein Training in den letzten zwölf Wochen");
  // Neun Wochen je eine Stunde, in der letzten vollen Woche fünf. Alles erfunden.
  const weekday = (new Date().getUTCDay() + 6) % 7;
  const lastWeek = weekday + 5;
  for (let back = 0; back < 9; back++) await own.bench(lastWeek + 7 * back, 60, 8);
  for (let more = 0; more < 4; more++) await own.bench(lastWeek, 60, 8);
  const claims = JSON.parse(Buffer.from((await own.headers()).authorization.split(".")[1]!, "base64url").toString());
  const values = Array.from({ length: 50 }, (_, ago) => {
    const bad = ago > weekday && ago <= weekday + 7;
    const day = new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
    return [["sleep_minutes", bad ? 280 : 430 + (ago % 3) * 10], ["resting_hr", bad ? 70 : 54 + (ago % 3)]].map(([metric, value]) => ({ person_id: claims.sub, day, metric, value, source: "apple", time_zone: "Europe/Berlin" }));
  }).flat();
  const stored = await request.post(`${API}/rest/v1/daily_metrics?on_conflict=person_id,day,metric,source`, { headers: { apikey: "sb_secret_test", prefer: "resolution=merge-duplicates" }, data: values });
  expect(stored.ok(), await stored.text()).toBe(true);

  await page.goto(PATH);
  await page.getByRole("link", { name: /^Belastung/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Belastung" })).toBeVisible();
  const slider = page.getByRole("slider", { name: "Woche" });
  await expect(slider).toHaveAttribute("aria-valuetext", /^Diese Woche: 0 Min., Bisher weniger/);
  await slider.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", "Letzte Woche: 5 Std., Deutlich mehr als sonst, Erholung Niedrig");
  const facts = page.getByRole("region", { name: "Letzte Woche", exact: true });
  await expect(facts).toContainText("5 Mal, 5 Std.");
  await expect(facts).toContainText("ErholungNiedrig");
});

test("bei einer Störung bleiben die fertigen Programme benutzbar", async ({ page, request }) => {
  const email = await signIn(page);
  await setBroken(request, email, "daten");
  await page.goto(`${WORKOUT}?plan=gym&tag=1`);
  await expect(heading(page, "Oberkörper A")).toBeVisible();
  await expect(page.getByRole("link", { name: "Training starten" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  for (const [name, path, atLeast] of [["Kacheln", `${WORKOUT}?plan=gym&tag=1`, 40], ["Fortschritt", `${PATH}/fortschritt`, 10], ["Belastung", `${PATH}/belastung`, 10], ["Übung", `${PATH}/uebungen/bankdruecken`, 15], ["Vorschlag", `${PATH}/vorschlag`, 30], ["Baukasten", `${PATH}/plan/neu`, 12]] as const) {
    test(`gut lesbar auf kleinen Bildschirmen und mit größter Schrift: ${name}, ${colorScheme}`, async ({ page, request }) => {
      test.slow();
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 320, height: 568 });
      const own = await data(request, await signIn(page));
      await own.body();
      await own.post("nutrition_goals", { kcal: 2500, protein: 180, carbohydrates: 310 });
      await own.post("training_goals", { goal: "build", steps: 8000, runs: 2, run_minutes: 30 });
      for (const [ago, weight] of [[30, 55], [20, 57.5], [10, 57.5], [3, 60]] as const) await own.bench(ago, weight, 8);
      await page.goto(path);
      if (name === "Baukasten") await button(page, "Zuhause").click();
      await expectReadable(page, atLeast);
    });
  }
}

test("ohne Anmeldung geht es zur Anmeldung", async ({ page }) => {
  for (const path of ["fortschritt", "vorschlag", "plan/neu", `plan/${crypto.randomUUID()}`]) {
    await page.goto(`${PATH}/${path}`);
    await expect(page).toHaveURL(/\/anmelden/);
  }
});
