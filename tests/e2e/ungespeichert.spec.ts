import { type BrowserContext, type Page, expect, test } from "@playwright/test";
import { problem, setBroken, signIn } from "../support/konto";

// Was im Tagebuch noch nicht gespeichert ist, darf nicht still verschwinden, egal wohin jemand tippt.

const cups = (page: Page) => page.getByRole("list", { name: "Koffein heute, einzeln" }).getByRole("listitem");
const coffee = (page: Page) => page.getByRole("button", { name: "Kaffee +90", exact: true }).click();
const unsaved = (page: Page) => page.getByRole("status").getByText("Noch nicht gespeichert");
const saved = (page: Page) => expect(page.getByText("Gespeichert um")).toBeVisible();
const area = (page: Page, name: string) => page.getByRole("navigation", { name: "Bereiche" }).getByRole("link", { name });

async function openDiary(page: Page) {
  const email = await signIn(page);
  await page.goto("/tagebuch");
  await expect(page.getByLabel("Notiz")).toBeEnabled();
  return email;
}

async function logIn(page: Page, email: string) {
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill("richtiges-passwort");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
}

/** Das Netz ist weg, die Seite lässt sich also auch nicht wechseln. */
async function offline(context: BrowserContext, page: Page) {
  await context.setOffline(true);
  await coffee(page);
  await expect(unsaved(page)).toBeVisible();
}

test("ohne Internet führt kein Link und kein Knopf von der Seite weg, solange etwas wartet", async ({ page, context }) => {
  await openDiary(page);
  await offline(context, page);
  await page.getByLabel("Notiz").fill("noch offen");
  for (const leave of [area(page, "Heute"), page.getByRole("link", { name: "Eigene Felder" }), page.getByRole("button", { name: "Öffnen" })]) {
    await leave.click();
    await expect(page.getByRole("status").getByText("Ohne Internet öffnet sich keine andere Seite")).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveURL("/tagebuch");
    await expect(cups(page)).toHaveCount(1);
  }
  // Mit dem Internet geht es weiter, und danach ist der Weg frei.
  await context.setOffline(false);
  await saved(page);
  await expect(unsaved(page)).toHaveCount(0);
  await area(page, "Heute").click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
  await page.goto("/tagebuch");
  await expect(cups(page)).toHaveCount(1);
  await expect(page.getByLabel("Notiz")).toHaveValue("noch offen");
});

test("ein Lauf lässt sich ohne Internet auch eintragen, während im Tagebuch noch etwas wartet", async ({ page, context, request }) => {
  const email = await openDiary(page);
  await setBroken(request, email, "entries");
  await coffee(page);
  await expect(unsaved(page)).toBeVisible();
  await area(page, "Training").click();
  await expect(page).toHaveURL("/eintragen/training");
  await expect(page.getByText("Lädt")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Ansichten" }).getByRole("link", { name: "Läufe" }).click();
  await expect(page.getByRole("button", { name: "Lauf eintragen" })).toBeVisible();
  await expect(page.getByText("Lädt")).toHaveCount(0);
  await expect(unsaved(page)).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Lauf eintragen" }).click();
  const sheet = page.getByRole("dialog", { name: "Lauf eintragen" });
  await sheet.getByLabel("Wie viele Minuten?").fill("500");
  await sheet.getByRole("button", { name: "Speichern" }).click();
  await expect(sheet).toContainText("Gib 5 bis 120 Minuten ein.");
  await sheet.getByLabel("Wie viele Minuten?").fill("32");
  await sheet.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Lauf eingetragen.")).toBeVisible();
});

test("antwortet das Netz gar nicht, sagt ein Link nach kurzer Zeit, warum nichts passiert", async ({ page, context }) => {
  await openDiary(page);
  await offline(context, page);
  // Verbunden, aber alles hängt.
  await page.route("**/*", () => {});
  await context.setOffline(false);
  await area(page, "Heute").click();
  await expect(page.getByRole("status").getByText("Ohne Internet öffnet sich keine andere Seite")).toBeVisible({ timeout: 8_000 });
  await expect(page).toHaveURL("/tagebuch");
  await expect(cups(page)).toHaveCount(1);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("ohne Internet geht auch mit der Zurück-Geste nichts Ungespeichertes verloren", async ({ page, context }) => {
  await signIn(page);
  await area(page, "Heute").click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
  await area(page, "Einträge").click();
  await expect(page.getByLabel("Notiz")).toBeEnabled();
  await page.evaluate(() => Object.assign(window, { same: true }));
  // Jedes Speichern holt die Seiten neu, die vorige liegt danach nicht mehr bereit.
  await coffee(page);
  await saved(page);
  await offline(context, page);
  await page.evaluate(() => history.back());
  await expect(page.getByRole("status").getByText("Ohne Internet öffnet sich keine andere Seite")).toBeVisible();
  await expect(page).toHaveURL("/tagebuch");
  await expect(cups(page)).toHaveCount(2);
  expect(await page.evaluate(() => "same" in window)).toBe(true);
  // Mit Internet führt dieselbe Geste wieder dorthin, wo man vorher war.
  await context.setOffline(false);
  await expect(unsaved(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
  await page.goto("/tagebuch");
  await expect(cups(page)).toHaveCount(2);
});

test("scheitert nur das Speichern, lässt sich die Seite wechseln, und der Hinweis kommt mit", async ({ page, request }) => {
  const email = await openDiary(page);
  await setBroken(request, email, "entries");
  await coffee(page);
  await expect(unsaved(page)).toBeVisible();
  await area(page, "Wir").click();
  await expect(page).toHaveURL(/\/wir/);
  await expect(unsaved(page)).toBeInViewport({ ratio: 1 });
  await page.goBack();
  await expect(page).toHaveURL("/tagebuch");
  await expect(cups(page)).toHaveCount(1);
  await expect(unsaved(page)).toBeVisible();
  await setBroken(request, email, false);
  await page.getByRole("button", { name: "Noch einmal versuchen" }).click();
  await expect(unsaved(page)).toHaveCount(0);
  await page.goto("/tagebuch");
  await expect(cups(page)).toHaveCount(1);
});

test("erscheint beim Zurückkehren die Fehlerseite, ist das Wartende danach noch da", async ({ page, request }) => {
  const email = await openDiary(page);
  await setBroken(request, email, "entries");
  await coffee(page);
  await expect(unsaved(page)).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("heading", { level: 1, name: "Gerade nicht erreichbar" })).toBeVisible({ timeout: 12_000 });
  await expect(unsaved(page)).toBeVisible();
  await setBroken(request, email, false);
  await page.getByRole("main").getByRole("button", { name: "Noch einmal versuchen" }).click();
  await expect(cups(page)).toHaveCount(1);
  await page.getByRole("status").getByRole("button", { name: "Noch einmal versuchen" }).click({ timeout: 2_000 }).catch(() => {}); // Vielleicht ist es schon von selbst angekommen.
  await expect(unsaved(page)).toHaveCount(0);
  await page.reload();
  await expect(cups(page)).toHaveCount(1);
});

test("läuft die Anmeldung ab, sagt die Seite es, und nach dem Anmelden kommt alles von selbst an", async ({ page, context }) => {
  const email = await openDiary(page);
  await context.clearCookies();
  await coffee(page);
  await expect(page).toHaveURL("/anmelden");
  await expect(page.getByRole("status").getByText("Melde dich wieder an, dann wird dein Eintrag gespeichert")).toBeVisible();
  // Der Hinweis verdeckt nichts, was man hier braucht.
  await page.getByRole("link", { name: "Datenschutz" }).click({ trial: true });
  const arrived = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/");
  await logIn(page, email);
  await arrived;
  await expect(unsaved(page)).toHaveCount(0);
  await page.goto("/tagebuch"); // Lädt neu, der Arbeitsspeicher ist danach leer.
  await expect(cups(page)).toHaveCount(1);
});

test("meldet sich danach jemand anderes an, bekommt niemand etwas vom Wartenden zu sehen", async ({ page, context }) => {
  await openDiary(page);
  await context.clearCookies();
  await coffee(page);
  await expect(page).toHaveURL("/anmelden");
  await expect(page.getByText("Kaffee")).toHaveCount(0);
  await logIn(page, `anderes-${crypto.randomUUID()}@example.test`);
  await expect(unsaved(page)).toHaveCount(0);
  await page.goto("/tagebuch");
  await expect(page.getByLabel("Notiz")).toBeEnabled();
  await expect(cups(page)).toHaveCount(0);
});

test("wechselt das Konto in einem anderen Tab, bleibt vom Text der vorigen Person nichts stehen", async ({ page, context }) => {
  await openDiary(page);
  await page.getByLabel("Notiz").fill("geheim ".repeat(300)); // Zu lang, deshalb bleibt es zum Berichtigen stehen.
  await expect(problem(page)).toContainText("2000 Zeichen");
  const second = await context.newPage();
  await second.goto("/konto");
  await second.getByRole("button", { name: "Abmelden" }).click();
  await expect(second).toHaveURL("/anmelden");
  await logIn(second, `anderes-${crypto.randomUUID()}@example.test`);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByLabel("Notiz")).toHaveValue("");
  await expect(problem(page)).toHaveCount(0);
});

test("zeichnet die Seite mitten im Einfügen neu, bleibt der eingefügte Text stehen und wird gespeichert", async ({ page }) => {
  await openDiary(page);
  // Erst steht der Text im Feld, dann zeichnet React neu, dann erst kommt das Ereignis dazu.
  await page.getByLabel("Notiz").evaluate(async (note: HTMLTextAreaElement) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(note, "eingefügt");
    document.querySelector<HTMLButtonElement>("[aria-label='4, gut']")!.click();
    await new Promise((resolve) => setTimeout(resolve, 300));
    note.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  await expect(page.getByLabel("Notiz")).toHaveValue("eingefügt");
  await page.getByLabel("Notiz").focus();
  await page.getByLabel("Notiz").blur();
  await saved(page);
  await page.reload();
  await expect(page.getByLabel("Notiz")).toHaveValue("eingefügt");
});

test("eine halb getippte Menge wird beim Wechseln der App nicht zum Eintrag", async ({ page }) => {
  await openDiary(page);
  const amount = page.getByLabel("Andere Menge in mg");
  await amount.pressSequentially("15");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await amount.pressSequentially("0");
  await page.keyboard.press("Enter");
  await expect(cups(page)).toHaveCount(1);
  await expect(cups(page)).toContainText("150 mg");
  await expect(amount).toHaveValue("");
});

test("Plus und Minus rechnen mit dem, was gerade im Feld steht", async ({ page }) => {
  await openDiary(page);
  const glasses = page.getByLabel("Alkohol in Gläsern");
  await glasses.fill("7");
  // Ohne dass das Feld vorher den Fokus verliert, so wie es ein Vorleseprogramm auslöst.
  await page.getByRole("button", { name: "Ein Glas mehr" }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(glasses).toHaveValue("8");
  await glasses.fill("5");
  await page.getByRole("button", { name: "Ein Glas weniger" }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(glasses).toHaveValue("4");
  await saved(page);
  await page.reload();
  await expect(glasses).toHaveValue("4");
});

test.describe("mit Service Worker", () => {
  test.use({ serviceWorkers: "allow" });

  test("die angetippte Erinnerung wechselt zum Tagebuch, ohne neu zu laden", async ({ page }) => {
    await signIn(page);
    // So meldet sich public/sw.js bei der offenen App.
    await page.evaluate(() => Object.assign(window, { same: true }));
    // Erst wenn die Seite fertig geladen ist, hört sie zu. Vorher bekäme der Service Worker keine Antwort und lüde selbst.
    await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => resolve(true);
      setTimeout(() => resolve(false), 200);
      navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: "tagebuch", ports: [port2] }));
    }))).toBe(true);
    await expect(page).toHaveURL("/tagebuch");
    await expect(page.getByLabel("Notiz")).toBeEnabled();
    expect(await page.evaluate(() => "same" in window)).toBe(true);
  });

  test("ohne Internet ersetzt auch die Offline-Seite nichts, was noch wartet", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Playwright kann nur Chromium samt Service Worker vom Netz trennen");
    await openDiary(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
    });
    await offline(context, page);
    await area(page, "Heute").click();
    await expect(page.getByRole("status").getByText("Ohne Internet öffnet sich keine andere Seite")).toBeVisible();
    await expect(cups(page)).toHaveCount(1);
  });
});
