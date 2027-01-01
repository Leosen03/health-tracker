import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { exportZip, phone, record } from "../support/export";
import { expectReadable, setBroken, signIn } from "../support/konto";
import { API } from "../support/ports";

// Alles erfunden. „Gestern“ in Berlin, damit der Tag vorbei ist.
const shift = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const TODAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format();
const DAY = shift(TODAY, -1);
const title = (day: string) => new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(day));
type Sent = { metric: string; day: string; hours: number[][] };

const pulse = (hour: number) => (hour < 7 ? 52 : hour === 18 ? 138 : 68 + (hour % 5) * 5);
const kcal = (hour: number) => (hour < 7 ? 2 : hour === 18 ? 310 : 20 + (hour % 4) * 12);
/** Ein ganzer Tag je Stunde, dazu ältere als Ganzes. */
const values = (days: number, day = DAY): Sent[] => [
  { metric: "heart_rate", day, hours: Array.from({ length: 24 }, (_, hour) => [hour, 10, pulse(hour) * 10, pulse(hour) - 6, pulse(hour) + 14]) },
  { metric: "active_kcal", day, hours: Array.from({ length: 24 }, (_, hour) => [hour, 10, kcal(hour), 0.1, kcal(hour)]) },
  { metric: "distance_km", day, hours: [[8, 5, 1.2, 0.1, 0.4], [18, 5, 6.4, 0.1, 2]] },
  { metric: "vo2max", day: shift(day, -2), hours: [[24, 1, 44.1, 44.1, 44.1]] },
  ...Array.from({ length: days }, (_, index): Sent[] => {
    const [before, wave] = [shift(day, -index - 1), (index * 7) % 11];
    return [
      { metric: "heart_rate", day: before, hours: [[24, 100, (66 + wave) * 100, 48, 130 + wave]] },
      { metric: "active_kcal", day: before, hours: [[24, 100, 420 + wave * 30, 1, 60]] },
      { metric: "oxygen_saturation", day: before, hours: [[24, 10, 960 + wave, 94, 99]] },
      { metric: "flights_climbed", day: before, hours: [[24, 4, 4 + wave, 1, 2]] },
    ];
  }).flat(),
];

async function load(page: Page, request: APIRequestContext, email: string, health: Sent[]) {
  const session = await (await request.post(`${API}/auth/v1/token?grant_type=password`, { headers: { apikey: "sb_publishable_test" }, data: { email, password: "richtiges-passwort" } })).json();
  const answer = await page.request.post("/api/import", { data: { person: session.user.id, health } });
  expect(answer.status(), await answer.text()).toBe(200);
  expect((await answer.json()).refused).toBe(0);
}
const day = (page: Page, name = title(DAY)) => page.getByRole("region", { name, exact: true });
const slider = (page: Page) => page.getByRole("slider", { name: "Stunde" });
const fact = (page: Page, name: string) => day(page).locator("dl div").filter({ hasText: name }).locator("dd");
const tile = (page: Page, name: string) => page.getByRole("region", { name: "Alle Messwerte" }).getByRole("listitem").filter({ hasText: name });

/** Fährt mit dem Finger auf die Mitte einer Stunde. */
async function pointAt(page: Page, hour: number) {
  const box = (await slider(page).boundingBox())!;
  const angle = ((hour + 0.5) / 24) * 2 * Math.PI;
  await page.mouse.move(box.x + box.width * (0.5 + Math.sin(angle) * 0.4), box.y + box.height * (0.5 - Math.cos(angle) * 0.4));
}

test("ohne Anmeldung geht es zum Anmelden", async ({ request }) => {
  expect((await request.get("/trends/tag")).url()).toMatch(/\/anmelden$/);
});

test("ohne Werte führt die Seite zum Import", async ({ page }) => {
  await signIn(page);
  await page.goto("/trends");
  await page.getByRole("main").getByRole("link", { name: "Dein Tag" }).click();
  await expect(page.getByRole("heading", { name: "Noch keine Stundenwerte" })).toBeVisible();
  await page.getByRole("link", { name: "Alte Daten holen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Archiv" })).toBeVisible();
});

test("zeigt den letzten Tag mit Werten, und im Ring lässt sich jede Stunde ziehen, tippen und mit Tasten wählen", async ({ page, request }) => {
  await load(page, request, await signIn(page), values(20));
  await page.goto("/trends/tag");
  await expect(day(page)).toBeVisible();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Ganzer Tag: Puls im Schnitt \d+, von 46 bis 152, [\d.]+ Kilokalorien, 7,6 Kilometer$/);
  await expect(fact(page, "Höchster")).toHaveText("152");

  await slider(page).scrollIntoViewIfNeeded();
  await pointAt(page, 3);
  await page.mouse.down();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "3 bis 4 Uhr: Puls im Schnitt 52, von 46 bis 66, 2 Kilokalorien");
  await pointAt(page, 18);
  await page.mouse.up();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "18 bis 19 Uhr: Puls im Schnitt 138, von 132 bis 152, 310 Kilokalorien, 6,4 Kilometer");
  await expect(fact(page, "km")).toHaveText("6,4");
  await pointAt(page, 5);
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^18 bis 19/);

  await slider(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^19 bis 20 Uhr/);
  await page.getByRole("button", { name: "Ganzen Tag zeigen" }).click();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Ganzer Tag/);
});

test("Kacheln: üblicher Bereich, letzter Wert und was noch fehlt", async ({ page, request }) => {
  await load(page, request, await signIn(page), values(20));
  await page.goto("/trends/tag");
  await expect(tile(page, "Aktive Kalorien")).toContainText(/Üblich \d+ bis \d+/);
  await expect(tile(page, "VO₂max")).toContainText("Kein Wert");
  await expect(tile(page, "VO₂max")).toContainText("Zuletzt 44,1 am");
  await expect(tile(page, "Gehen und Laufen")).toContainText("nach 14 weiteren Tagen");
  await expect(tile(page, "Handgelenk")).toHaveCount(0);
});

test("blättern, springen und ein Tag ohne Stunden", async ({ page, request }) => {
  await load(page, request, await signIn(page), values(3));
  await page.goto("/trends/tag");
  await page.getByRole("link", { name: "Voriger Tag" }).click();
  await expect(day(page, title(shift(DAY, -1)))).toContainText("je Stunde fehlen");
  await expect(slider(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Nächster Tag" }).click();
  await expect(day(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Nächster Tag" })).toHaveAttribute("aria-disabled", "true");
  await page.getByLabel("Datum").fill(shift(DAY, -3));
  await page.getByRole("button", { name: "Anzeigen" }).click();
  await expect(day(page, title(shift(DAY, -3)))).toBeVisible();
  await expect(page.getByRole("link", { name: "Voriger Tag" })).toHaveAttribute("aria-disabled", "true");
  for (const wrong of ["2026-02-30", "quatsch", "2999-01-01"]) {
    await page.goto(`/trends/tag?tag=${wrong}`);
    await expect(day(page)).toBeVisible();
  }
});

test("die andere Person sieht nichts davon", async ({ page, request, browser }) => {
  await load(page, request, await signIn(page), values(1));
  const other = await (await browser.newContext()).newPage();
  await signIn(other);
  await other.goto(`/trends/tag?tag=${DAY}`);
  await expect(other.getByRole("heading", { name: "Noch keine Stundenwerte" })).toBeVisible();
  await other.context().close();
});

test("Störung: verständliche Meldung, und danach geht es weiter", async ({ page, request }) => {
  const email = await signIn(page);
  await load(page, request, email, values(1));
  await setBroken(request, email, "health_values");
  await page.goto("/trends/tag");
  await expect(page.getByRole("button", { name: /noch einmal|erneut/i })).toBeVisible();
  await setBroken(request, email, false);
  await page.goto("/trends/tag");
  await expect(day(page)).toBeVisible();
});

test("vom Export bis zum Ring: Der Import bringt den Tag mit, zweimal laden ändert nichts", async ({ page }) => {
  await signIn(page);
  const at = (hour: number, minute = 0) => `${DAY} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00 +0100`;
  const buffer = exportZip([
    ...[60, 64, 80].map((value, index) => record("heart", at(9, index), at(9, index), value)),
    record("kcal", at(9), at(9, 10), 40), record("kcal", at(9, 5), at(9, 8), 30, phone),
    record("heart", `${shift(DAY, -500)} 12:00:00 +0100`, `${shift(DAY, -500)} 12:00:00 +0100`, 77),
  ], `${TODAY} 12:00:00 +0100`);
  for (let round = 0; round < 2; round++) {
    await page.goto("/trends/archiv");
    await page.getByLabel("Export aus Apple Health").setInputFiles({ name: "Export.zip", mimeType: "application/zip", buffer });
    await expect(page.getByRole("heading", { name: "2 Tage gefunden" })).toBeVisible();
    await page.getByRole("button", { name: "In die App laden" }).click();
    await expect(page.getByText("3 Werte sind in deinem Konto.")).toBeVisible();
  }
  await page.getByRole("link", { name: "Deine Tage ansehen" }).click();
  await expect(day(page)).toBeVisible();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Ganzer Tag: Puls im Schnitt 68, von 60 bis 80, 40 Kilokalorien");
  await page.goto(`/trends/tag?tag=${shift(DAY, -500)}`);
  await expect(day(page, title(shift(DAY, -500)))).toContainText("je Stunde fehlen");
  await expect(day(page, title(shift(DAY, -500))).locator("dl div").filter({ hasText: "Höchster" })).toContainText("77");
  await page.goto(`/trends/tag?tag=${shift(DAY, -400)}`);
  await expect(day(page, title(shift(DAY, -400)))).toContainText("Für diesen Tag gibt es hier keine Werte.");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar und mit größter Schrift nichts abgeschnitten: ${colorScheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await load(page, request, await signIn(page), values(20));
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/trends/tag");
    await expect(day(page)).toBeVisible();
    await expectReadable(page, 20);
  });
}
