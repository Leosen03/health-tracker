import { randomUUID } from "node:crypto";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { localDay } from "../../diagramme/zeitraum";
import { shiftDay } from "../../heute/rechnen";
import { device, expectReadable, setBroken, signIn } from "../support/konto";

const TODAY = () => localDay(new Date(), "Europe/Berlin");
const orb = (page: Page) => page.getByRole("region").filter({ has: page.getByRole("list", { name: "Die letzten sieben Tage" }) });
const beads = (page: Page) => page.getByRole("list", { name: "Die letzten sieben Tage" }).getByRole("listitem");

/** Welche Frage dran ist, hängt vom Tag ab. */
const answers: Record<string, string> = { "Wie viel Wasser hast du in 30 Tagen eingetragen?": "4,5 Liter", "An wie vielen der letzten 30 Tage hast du etwas eingetragen?": "3 Tage" };

/** Trägt mit der Anmeldung der Person ein. Alles erfunden. */
async function filler(request: APIRequestContext, email: string) {
  const own = await device(request, email);
  const at = (ago: number) => (ago ? `${shiftDay(TODAY(), -ago)}T12:00:00Z` : new Date().toISOString());
  const eat = (ago: number, change: object = {}) => own.post("food_log", { id: randomUUID(), occurred_at: at(ago), time_zone: "Europe/Berlin", name: "Skyr", amount: 200, unit: "g", kcal: 60, ...change });
  const diary = (ago: number) => own.entry(at(ago), { mood: 4 });
  const drink = (ago: number) => eat(ago, { name: "Wasser", amount: 1500, unit: "ml", kcal: null, water: true });
  return { ...own, eat, diary, drink, fill: async (ago: number) => { await Promise.all([eat(ago), diary(ago), drink(ago)]); } };
}

test("ein neues Konto: leere Kugel, ein nächster Schritt und keine erfundene Entdeckung", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(orb(page)).toContainText("Bring Farbe hinein");
  await expect(orb(page)).toContainText("0 von 3 Bereichen");
  await expect(orb(page)).toContainText("dann wartet hier täglich eine Entdeckung");
  await expect(beads(page)).toHaveCount(7);
  await orb(page).getByRole("link", { name: "Ins Tagebuch eintragen" }).click();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Heute");
  await expect(page).toHaveURL(/\/tagebuch$/);
});

test("mit dem dritten Eintrag ist der Tag voll, die Entdeckung geht auf und bleibt offen", async ({ page, request }) => {
  const own = await filler(request, await signIn(page));
  await Promise.all([1, 2, 4].map(own.fill));
  await own.diary(0);
  await own.drink(0);
  await own.drink(0); // Zweimal Wasser ist ein Funke.
  await page.goto("/");
  await expect(orb(page)).toContainText("Nur noch ein Bereich");
  await expect(orb(page)).toContainText("2 von 3 Bereichen");
  await expect(orb(page)).toContainText("Serie: 3 Tage");
  const question = (await orb(page).getByText(/\?$/).textContent())!;
  expect(Object.keys(answers)).toContain(question);
  const answer = answers[question]!;
  // Die Antwort ist noch gar nicht auf dem Gerät.
  expect(await page.content()).not.toContain(answer);
  await expect(orb(page).getByRole("link", { name: "Essen eintragen" })).toBeVisible();

  await own.eat(0);
  await page.reload();
  await expect(orb(page)).toContainText("Dein Tag ist voll");
  await expect(orb(page)).toContainText("Serie: 4 Tage");
  await expect(beads(page).last()).toContainText("voll");
  await orb(page).getByRole("button", { name: "Entdeckung öffnen" }).click();
  await expect(orb(page).getByText(answer, { exact: true })).toBeFocused();
  await page.reload();
  await expect(orb(page).getByText(answer, { exact: true })).toBeVisible();
  await expect(orb(page).getByRole("button", { name: "Entdeckung öffnen" })).toHaveCount(0);
});

test("ein Haken auf derselben Seite füllt die Kugel sofort", async ({ page, request }) => {
  const own = await filler(request, await signIn(page));
  await own.habit("Lesen", shiftDay(TODAY(), -1));
  await page.goto("/");
  await expect(orb(page)).toContainText("0 von 3 Bereichen");
  await page.getByRole("checkbox", { name: /Lesen/ }).or(page.getByRole("button", { name: /Lesen/ })).first().click();
  await expect(orb(page)).toContainText("1 von 3 Bereichen");
});

test("jeder sieht nur die eigene Kugel", async ({ page, request, browser, baseURL }) => {
  const own = await filler(request, await signIn(page));
  await own.fill(0);
  await page.goto("/");
  await expect(orb(page)).toContainText("Dein Tag ist voll");
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signIn(other);
  await other.goto("/");
  await expect(orb(other)).toContainText("0 von 3 Bereichen");
  await other.context().close();
});

test("eine Störung lässt den Rest der Seite stehen", async ({ page, request }) => {
  const email = await signIn(page);
  await setBroken(request, email, "entries");
  await page.goto("/");
  await expect(page.getByText("Deine Kugel lässt sich gerade nicht laden.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Erholung" })).toBeVisible();
});

test("ohne Messwerte stehen Kugel und Serie trotzdem da", async ({ page, request }) => {
  const email = await signIn(page);
  const own = await filler(request, email);
  await Promise.all([0, 1].map(own.fill));
  await setBroken(request, email, "daily_metrics");
  await page.goto("/");
  await expect(orb(page)).toContainText("Dein Tag ist voll");
  await expect(orb(page)).toContainText("Serie: 2 Tage");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar, auch klein und mit größter Schrift: ${colorScheme}`, async ({ page, request }) => {
    const own = await filler(request, await signIn(page));
    await Promise.all([0, 1, 2, 3].map(own.fill));
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/");
    await orb(page).getByRole("button", { name: "Entdeckung öffnen" }).click();
    await expectReadable(page, 20);
  });
}
