import { type Page, expect, test } from "@playwright/test";
import { DAY, addTo, closeSheets, expand, own, showBarcode, showOwn, writer } from "../support/ernaehrung";
import { toInstant } from "../../tagebuch/zeit";
import { expectReadable, signIn } from "../support/konto";

// Tagesprotokoll. Alle Produkte und Mengen sind erfunden, jedes Konto ist neu und leer.
const PATH = "/eintragen/ernaehrung";
/** Kennt der Nachbau von Open Food Facts, siehe tests/support/anmeldung-server.mjs. */
const OFF = "2001234567893";
const OWN_CODE = "2005550001116";
const LARGEST = "html { font-size: 51px !important; }";

const day = (page: Page, name = "Heute") => page.getByRole("region", { name, exact: true });
const total = (page: Page, name: string) => day(page).getByRole("group", { name, exact: true });
const meals = (page: Page) => day(page).getByRole("group", { name: "Mahlzeiten" });
/** Die Wassereinträge, nachdem der Knopf „3 Einträge“ sie aufgeklappt hat. */
const drunk = (page: Page) => day(page).getByRole("list", { name: "Getrunken" });
const showDrunk = (page: Page) => day(page).getByRole("button", { name: /^\d+ (Eintrag|Einträge)$/ }).click();

async function open(page: Page) {
  await signIn(page);
  await page.goto(PATH);
  await expect(page.getByRole("heading", { level: 2, name: "Heute" })).toBeVisible();
}

async function createFood(page: Page, values: Record<string, string>) {
  await showOwn(page);
  await own(page).getByRole("link", { name: "Produkt anlegen" }).click();
  for (const [label, text] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(text);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ernährung" })).toBeVisible();
}

async function water(page: Page, ml: "250" | "500") {
  await day(page).getByRole("button", { name: ml === "250" ? "Ein Glas mehr" : "500 ml", exact: true }).click();
  await expect(day(page).getByRole("status").filter({ hasText: `${ml} ml Wasser eingetragen.` })).toBeVisible();
}

test("braucht eine Anmeldung", async ({ request }) => {
  for (const path of [PATH, `${PATH}/ziele`]) expect((await request.get(path)).url()).toMatch(/\/anmelden$/);
});

test("Wasser: feste und eigene Mengen, ohne Ziel nur der Wert", async ({ page }) => {
  await open(page);
  await expect(total(page, "Wasser")).toHaveText("0,00 L0 Gläser zu 250 ml. Noch kein Wasserziel.");
  await expect(meals(page).getByText("Noch nichts eingetragen", { exact: true })).toHaveCount(4);
  await water(page, "250");
  await water(page, "500");
  await day(page).getByRole("button", { name: "Andere Menge" }).click();
  await expect(day(page).getByRole("radio", { name: "Milliliter" })).toBeChecked();
  const field = day(page).getByLabel("Menge in ml");
  await field.fill("abc");
  await day(page).getByRole("button", { name: "Eintragen", exact: true }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("33,5");
  await day(page).getByRole("button", { name: "Eintragen", exact: true }).click();
  await expect(day(page).getByRole("status").filter({ hasText: "33,5 ml Wasser eingetragen." })).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(total(page, "Wasser")).toContainText("0,7835 L");
  await expect(total(page, "Wasser")).toContainText("3 Gläser zu 250 ml");
  await expect(total(page, "Wasser").getByRole("meter")).toHaveCount(0);
  await showDrunk(page);
  await expect(drunk(page).getByRole("listitem")).toHaveCount(3);
  // Neu geladen ist alles noch da.
  await page.reload();
  await expect(total(page, "Wasser")).toContainText("0,7835 L");
});

test("Essen: eigenes Produkt aus der Liste und nach dem Scan, fehlende Angaben heißen „mindestens“", async ({ page }) => {
  await open(page);
  await createFood(page, { Name: "Haferflocken", "Nummer unter dem Barcode": OWN_CODE, "Energie in kcal": "370", "Eiweiß in g": "13,5", "Fett in g": "7", "Kohlenhydrate in g": "58" });
  await createFood(page, { Name: "Apfel", "Eiweiß in g": "0,3" });

  await showOwn(page, "Snacks");
  await own(page).getByRole("button", { name: "Apfel eintragen" }).click();
  await expect(own(page).getByRole("button", { name: "Apfel eintragen" })).toHaveAttribute("aria-expanded", "true");
  await own(page).getByRole("radio", { name: "Gramm" }).check();
  await own(page).getByLabel("Menge in g").fill("150");
  await own(page).getByRole("button", { name: "Eintragen", exact: true }).click();
  await expect(own(page).getByRole("status")).toHaveText("150 g „Apfel“ eingetragen.");
  await closeSheets(page);
  await expect(total(page, "Heute gegessen")).toContainText("keine Angabe");
  await expect(total(page, "Heute gegessen")).toContainText("1 Eintrag ohne Angabe");

  await showBarcode(page, "Frühstück");
  await page.getByLabel("Nummer unter dem Barcode").fill(OWN_CODE);
  await page.getByLabel("Nummer unter dem Barcode").press("Enter");
  const scanned = page.getByRole("dialog", { name: "Haferflocken", exact: true });
  await scanned.getByRole("radio", { name: "Gramm" }).check();
  await scanned.getByLabel("Menge in g").fill("50");
  await scanned.getByRole("button", { name: "Eintragen" }).click();
  await expect(page.getByRole("status").filter({ hasText: "50 g „Haferflocken“ eingetragen." })).toBeVisible();
  await closeSheets(page);

  await expect(total(page, "Heute gegessen")).toContainText("mindestens 185 kcal");
  await expect(total(page, "Heute gegessen")).toContainText("1 Eintrag ohne Angabe");
  await expect(total(page, "Eiweiß")).toContainText("7,2 g");
  await expect(total(page, "Eiweiß")).not.toContainText("mindestens");
  // Wo etwas dazukam, ist die Mahlzeit schon aufgeklappt.
  await expect(meals(page).getByRole("list", { name: "Frühstück" }).getByRole("button", { name: /Haferflocken/ })).toHaveText("Haferflocken50 g185 kcal");
  await expect(meals(page).getByRole("list", { name: "Snacks" }).getByRole("button", { name: /Apfel/ })).toHaveText("Apfel150 gkcal: keine Angabe");
});

test("ein Fund von Open Food Facts lässt sich gleich eintragen", async ({ page }) => {
  await open(page);
  await showBarcode(page, "Abendessen");
  await page.getByLabel("Nummer unter dem Barcode").fill(OFF);
  await page.getByLabel("Nummer unter dem Barcode").press("Enter");
  const sheet = page.getByRole("dialog", { name: "Haferkekse" });
  await expect(sheet.getByRole("group", { name: "Energie" })).toHaveText("45 kcal");
  await sheet.getByRole("radio", { name: "Gramm" }).check();
  await sheet.getByLabel("Menge in g").fill("50");
  await expect(sheet.getByRole("group", { name: "Energie" })).toHaveText("226 kcal");
  await sheet.getByRole("button", { name: "Eintragen" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "50 g „Haferkekse“ eingetragen." })).toBeVisible();
  await closeSheets(page);
  await expect(meals(page).getByRole("list", { name: "Abendessen" }).getByRole("button", { name: /Haferkekse/ })).toHaveText("Haferkekse50 g226 kcal");
});

test("Ziele: freiwillig, mit Balken, über dem Ziel voll und ohne Bewertung", async ({ page }) => {
  await open(page);
  await water(page, "500");
  await water(page, "500");
  await day(page).getByRole("link", { name: "Ziele festlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ziele" })).toBeVisible();
  for (const label of ["Energie in kcal", "Eiweiß in g", "Fett in g", "Kohlenhydrate in g", "Wasser in ml"]) await expect(page.getByLabel(label)).toHaveValue("");
  await page.getByLabel("Energie in kcal").fill("2,5");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByLabel("Energie in kcal")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Energie in kcal")).toBeFocused();
  await page.getByLabel("Energie in kcal").fill("2100");
  await page.getByLabel("Wasser in ml").fill("750");
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page.getByRole("heading", { level: 2, name: "Heute" })).toBeVisible();
  await expect(total(page, "Heute gegessen")).toContainText("0 / 2.100 kcal");
  await expect(total(page, "Heute gegessen").getByRole("meter")).toHaveAttribute("aria-valuetext", "0 von 2.100 kcal");
  const meter = total(page, "Wasser").getByRole("meter");
  await expect(meter).toHaveAttribute("aria-valuetext", "1,00 von 0,75 Litern");
  await expect(meter).toHaveAttribute("aria-valuenow", "750");
  await expect(total(page, "Wasser")).toContainText("1,00 L / 0,75 L");
  await expect(total(page, "Wasser")).toContainText("133 %");
  // Der Ring ist voll, nicht mehr.
  await expect(meter.locator("circle").nth(1)).toHaveAttribute("stroke-dasharray", "1 2");
  // 30, 40, 25 und 5 Prozent vom Tagesziel.
  for (const [name, text] of [["Frühstück", "0 / 630 kcal"], ["Mittagessen", "0 / 840 kcal"], ["Abendessen", "0 / 525 kcal"], ["Snacks", "0 / 105 kcal"]]) {
    await expect(meals(page).getByRole("button", { name: new RegExp(`^${name}(?!:)`) })).toContainText(text!);
  }
  await expect(total(page, "Eiweiß").getByRole("meter")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(/zu viel|zu wenig|Warnung|\bgut\b|geschafft/i);

  await day(page).getByRole("link", { name: "Ziele festlegen" }).click();
  await expect(page.getByLabel("Wasser in ml")).toHaveValue("750");
  await page.getByLabel("Wasser in ml").fill("");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(total(page, "Wasser").getByRole("meter")).toHaveCount(0);
  await expect(total(page, "Heute gegessen").getByRole("meter")).toHaveCount(1);
});

test("Menge ändern und löschen, mit Rückfrage und sinnvollem Fokus", async ({ page }) => {
  await open(page);
  await water(page, "250");
  await showDrunk(page);
  const row = drunk(page).getByRole("button", { name: /Wasser/ });
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(drunk(page).getByLabel("Anzahl Gläser")).toHaveValue("1");
  await drunk(page).getByRole("radio", { name: "Milliliter" }).check();
  const amount = drunk(page).getByLabel("Menge in ml");
  await expect(amount).toHaveValue("250");
  await amount.fill("300");
  await drunk(page).getByRole("button", { name: "Speichern" }).click();
  await expect(row).toContainText("300 ml");
  await expect(row).toBeFocused();
  await expect(total(page, "Wasser")).toContainText("0,30 L");

  await row.click();
  page.once("dialog", (dialog) => void dialog.dismiss());
  await drunk(page).getByRole("button", { name: "Löschen" }).click();
  await expect(row).toBeVisible();
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe("„Wasser“ löschen? Das lässt sich nicht rückgängig machen.");
    void dialog.accept();
  });
  await drunk(page).getByRole("button", { name: "Löschen" }).click();
  await expect(day(page).getByRole("status").filter({ hasText: "„Wasser“ gelöscht." })).toBeVisible();
  await expect(day(page).getByRole("heading", { name: "Wasserzähler" })).toBeFocused();
  await expect(drunk(page)).toHaveCount(0);
  await expect(total(page, "Wasser")).toContainText("0,00 L");
});

test("voriger Tag: eigene Einträge, und künftige Tage gibt es nicht", async ({ page }) => {
  await open(page);
  await water(page, "250");
  const next = day(page).getByRole("link", { name: "Nächster Tag" });
  await expect(next).toHaveAttribute("aria-disabled", "true");

  await day(page).getByRole("link", { name: "Voriger Tag" }).click();
  await expect(page).toHaveURL(/\?tag=\d{4}-\d\d-\d\d$/);
  await expect(day(page, "Gestern")).toBeVisible();
  await expect(day(page, "Gestern").getByText("Noch nichts eingetragen", { exact: true })).toHaveCount(4);
  await day(page, "Gestern").getByRole("button", { name: "500 ml", exact: true }).click();
  await expect(day(page, "Gestern").getByRole("group", { name: "Wasser", exact: true })).toContainText("0,50 L");
  await page.reload();
  await expect(day(page, "Gestern").getByRole("group", { name: "Wasser", exact: true })).toContainText("0,50 L");

  await day(page, "Gestern").getByRole("link", { name: "Voriger Tag" }).click();
  await expect(day(page, "Gestern")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("region").first().getByText("Noch nichts eingetragen", { exact: true })).toHaveCount(4);
  await page.getByRole("link", { name: "Nächster Tag" }).click();
  await expect(day(page, "Gestern")).toBeVisible();
  await day(page, "Gestern").getByRole("link", { name: "Nächster Tag" }).click();
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));
  await expect(total(page, "Wasser")).toContainText("0,25 L");

  await page.goto(`${PATH}?tag=2999-01-01`);
  await expect(day(page)).toBeVisible();
  await expect(total(page, "Wasser")).toContainText("0,25 L");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar und bei größter Schrift ohne Überlauf: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    await createFood(page, { Name: "Vollkornbrot mit sehr langem Namen", "Energie in kcal": "240" });
    await showOwn(page, "Frühstück");
    await own(page).getByRole("button", { name: /eintragen$/ }).click();
    await own(page).getByRole("radio", { name: "Gramm" }).check();
    await own(page).getByLabel("Menge in g").fill("80");
    await own(page).getByRole("button", { name: "Eintragen", exact: true }).click();
    // Jeder neue Eintrag verschiebt die Seite. Käme er mitten in einem Klick, träfe das Loslassen etwas anderes.
    await expect(meals(page).getByRole("listitem")).toHaveCount(1);
    await closeSheets(page);
    await water(page, "500");
    await showDrunk(page);
    await expect(drunk(page).getByRole("listitem")).toHaveCount(1);
    await day(page).getByRole("link", { name: "Ziele festlegen" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ziele" })).toBeVisible();
    await expectReadable(page, 8);
    await page.reload();
    await page.getByLabel("Energie in kcal").fill("2100");
    await page.getByLabel("Wasser in ml").fill("2000");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(total(page, "Heute gegessen").getByRole("meter")).toBeVisible();
    await expand(page, "Frühstück");
    await meals(page).getByRole("button", { name: /Vollkornbrot/ }).click();
    await day(page).getByRole("button", { name: "Andere Menge" }).click();
    await expectReadable(page, 30);
    await page.addStyleTag({ content: LARGEST });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("Tippflächen sind groß genug", async ({ page, isMobile }) => {
  test.skip(!isMobile, "gilt für Finger");
  await open(page);
  await water(page, "250");
  await showDrunk(page);
  const targets = [
    day(page).getByRole("link", { name: "Voriger Tag" }), day(page).getByRole("link", { name: "Nächster Tag" }),
    day(page).getByRole("button", { name: "Ein Glas mehr" }), day(page).getByRole("button", { name: "Ein Glas weniger" }), day(page).getByRole("button", { name: "500 ml", exact: true }), drunk(page).getByRole("button", { name: /Wasser/ }),
    day(page).getByRole("link", { name: "Ziele festlegen" }), meals(page).getByRole("button", { name: /^Snacks(?!:)/ }), meals(page).getByRole("button", { name: "Snacks: etwas eintragen" }), day(page).getByRole("link", { name: "Gewicht eintragen" }),
  ];
  for (const target of targets) {
    const box = (await target.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
});

test("um Mitternacht bleibt ein offenes Blatt mit der angefangenen Menge stehen", async ({ page }) => {
  const { post } = await writer(page.request, await signIn(page));
  await post("foods", { id: crypto.randomUUID(), name: "Quark", unit: "g", kcal: 70 });
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  await page.clock.install({ time: toInstant(`${today}T23:59`, "Europe/Berlin")! });
  await page.goto(PATH);
  await showOwn(page);
  await own(page).getByRole("button", { name: "Quark eintragen" }).click();
  await own(page).getByRole("radio", { name: "Gramm" }).check();
  await own(page).getByLabel("Menge in g").fill("175");
  // Woran man den neuen Tag sieht: Der alte steht jetzt mit Datum in der Adresse seines Tages.
  const old = page.locator(`a[href="${PATH}?tag=${today}"]`);
  await expect(old).toHaveCount(0);
  await page.clock.fastForward("02:00");
  await expect(old).not.toHaveCount(0);
  await expect(own(page).getByLabel("Menge in g")).toHaveValue("175");
});

/** Der Server speichert noch, aber die App erfährt es beim nächsten Mal nicht. */
async function loseNextAnswer(page: Page) {
  let lost = false;
  await page.route(`**${PATH}`, async (route) => {
    if (route.request().method() !== "POST" || lost) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
}

test("geht die Antwort beim Glas verloren und steht es danach doch da, zählt das nächste Glas dazu", async ({ page }) => {
  await open(page);
  const glass = day(page).getByRole("button", { name: "Ein Glas mehr" });
  await glass.click();
  await expect(total(page, "Wasser")).toContainText("0,25 L");
  await loseNextAnswer(page);
  await glass.click();
  await expect(day(page).getByRole("alert")).toBeVisible();
  // Das Entfernen lädt den Tag neu: Das erste Glas ist weg, das verlorene zu sehen.
  await day(page).getByRole("button", { name: "Ein Glas weniger" }).click();
  await expect(day(page).getByText("250 ml Wasser entfernt.")).toBeVisible();
  await expect(total(page, "Wasser")).toContainText("0,25 L");
  await glass.click();
  await expect(day(page).getByText("250 ml Wasser eingetragen.")).toBeVisible();
  await expect(total(page, "Wasser")).toContainText("0,50 L");
});

for (const [from, log] of [
  ["der Suche", async (page: Page) => {
    await addTo(page);
    await page.getByRole("list", { name: "Zuletzt gegessen" }).getByRole("button", { name: /Skyr/ }).click();
    await page.getByRole("dialog", { name: "Skyr" }).getByRole("button", { name: "Eintragen" }).click();
  }],
  ["den eigenen Produkten", async (page: Page) => {
    await showOwn(page);
    await own(page).getByRole("button", { name: "Quark eintragen" }).click();
    await own(page).getByRole("radio", { name: "Gramm" }).check();
    await own(page).getByLabel("Menge in g").fill("200");
    await own(page).getByRole("button", { name: "Eintragen", exact: true }).click();
  }],
] as const) {
  test(`geht die Antwort beim Eintragen aus ${from} verloren, bleibt es auch nach dem Schließen des Blatts ein Eintrag`, async ({ page }) => {
    const { eat, post } = await writer(page.request, await signIn(page));
    await eat({ occurred_at: new Date(Date.now() - DAY).toISOString() });
    await post("foods", { id: crypto.randomUUID(), name: "Quark", unit: "g", kcal: 70 });
    await page.goto(PATH);
    await loseNextAnswer(page);
    const list = meals(page).getByRole("button", { name: /^(Skyr|Quark)/ });
    await log(page);
    await expect(page.locator("dialog[open]").last().getByRole("alert")).toBeVisible();
    await closeSheets(page);
    await expect(list).toHaveCount(0);
    await log(page);
    await expect(page.getByText(/^200 g „(Skyr|Quark)“ eingetragen\.$/)).toBeVisible();
    await closeSheets(page);
    await expect(list).toHaveCount(1);
    // Jetzt steht es da. Noch einmal ist deshalb Absicht.
    await log(page);
    await expect(page.getByText(/^200 g „(Skyr|Quark)“ eingetragen\.$/)).toBeVisible();
    await closeSheets(page);
    await expect(list).toHaveCount(2);
  });
}

test("geht die Antwort verloren: dieselbe Menge bleibt ein Eintrag, eine andere wird ein neuer", async ({ page }) => {
  await open(page);
  let lost = 0;
  await page.route(`**${PATH}`, async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await route.fetch(); // Der Server speichert noch, aber die App erfährt es nicht.
    await route.abort();
  });
  const glass = day(page).getByRole("button", { name: "Ein Glas mehr" });
  await day(page).getByRole("button", { name: "Andere Menge" }).click();
  const failed = day(page).getByRole("alert");
  await glass.click();
  await expect(failed).toBeVisible();
  // Gescheitert ist der Knopf, nicht das Feld daneben.
  await expect(day(page).getByLabel("Menge in ml")).not.toHaveAttribute("aria-invalid", "true");
  await water(page, "250");
  await expect(failed).toHaveCount(0);
  await expect(total(page, "Wasser")).toContainText("0,25 L");

  lost = 0;
  await glass.click();
  await expect(failed).toBeVisible();
  await expect(day(page).getByText("250 ml Wasser eingetragen.")).toHaveCount(0);
  await water(page, "500");
  await expect(total(page, "Wasser")).toContainText("1,00 L");
  await showDrunk(page);
  await expect(drunk(page).getByRole("listitem")).toHaveCount(3);
});

test("Wasserzähler: ein Glas weniger nimmt genau ein Glas zurück und geht nie unter 0", async ({ page }) => {
  await open(page);
  const less = day(page).getByRole("button", { name: "Ein Glas weniger" });
  await expect(less).toHaveAttribute("aria-disabled", "true");
  await water(page, "500");
  await water(page, "250");
  await less.click();
  await expect(day(page).getByRole("status").filter({ hasText: "250 ml Wasser entfernt." })).toBeVisible();
  await expect(total(page, "Wasser")).toContainText("0,50 L");
  // Ohne einzelnes Glas wird der größere Eintrag kleiner.
  await less.click();
  await expect(total(page, "Wasser")).toContainText("0,25 L");
  await less.click();
  await expect(total(page, "Wasser")).toContainText("0,00 L");
  await expect(less).toHaveAttribute("aria-disabled", "true");
  await page.reload();
  await expect(total(page, "Wasser")).toContainText("0,00 L");
});

test("Woche: ein Ring je Tag, seine Zahl steht dabei, leere und künftige Tage zeigen keine 0", async ({ page, request }) => {
  await page.clock.setFixedTime(new Date("2026-01-15T11:00:00Z")); // Donnerstag
  const other = await writer(request, await signIn(page));
  await other.post("nutrition_goals", { kcal: 2000 });
  await other.eat({ occurred_at: "2026-01-12T11:00:00Z", amount: 1000, kcal: 100 });
  await other.eat({ occurred_at: "2026-01-13T11:00:00Z", amount: 1000, kcal: 250 });
  await other.eat({ occurred_at: "2026-01-13T12:00:00Z", kcal: null });
  // Neujahr in New York: Der Eintrag zählt zum Tag an seinem Ort.
  await other.eat({ occurred_at: "2026-01-02T03:00:00Z", time_zone: "America/New_York", amount: 500, kcal: 100 });
  await page.goto(`${PATH}?tag=2026-01-14`);
  const week = page.getByRole("list", { name: "Woche" });
  await expect(week.getByRole("listitem")).toHaveText(["Mo121.000", "Di132.500+", "Mi14–", "Do15–", "Fr16", "Sa17", "So18"]);
  await expect(week.getByRole("link")).toHaveCount(4);
  await expect(week.getByRole("link", { name: "Montag, 12. Januar: 1.000 kcal" }).locator("circle").nth(1)).toHaveAttribute("stroke-dasharray", "0.5 2");
  await expect(week.getByRole("link", { name: "Dienstag, 13. Januar: mindestens 2.500 kcal" }).locator("circle").nth(1)).toHaveAttribute("stroke-dasharray", "1 2");
  await expect(week.getByRole("link", { name: "Mittwoch, 14. Januar: keine Einträge" })).toHaveAttribute("aria-current", "date");
  await week.getByRole("link", { name: /^Montag/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Montag, 12. Januar" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Gegessen", exact: true })).toContainText("1.000 / 2.000 kcal");
  await page.getByRole("link", { name: "Voriger Tag" }).click();
  await expect(week.getByRole("listitem").first()).toContainText("Mo5");
  await page.goto(`${PATH}?tag=2026-01-02`);
  await expect(week.getByRole("listitem").nth(3)).toHaveText("Do1500");
});

test("Gewicht und Aktivität stehen daneben, ohne Wert als Wort, und ändern das Ziel nicht", async ({ page, request }) => {
  const other = await writer(request, await signIn(page));
  await other.post("nutrition_goals", { kcal: 2000 });
  await page.goto(PATH);
  const beside = page.getByRole("group", { name: "Gewicht und Aktivität" });
  await expect(beside.getByRole("link", { name: /^Gewicht/ }).first()).toHaveText("GewichtNoch keine Angabe");
  await expect(beside.getByRole("link", { name: /^Sportliche/ })).toHaveText("Sportliche AktivitätNoch kein Training");
  await other.post("weight_entries", { day: "2026-01-15", weight: 76 });
  await other.train({ kcal: 280 });
  await other.train({ kcal: null });
  await other.train({ kcal: 999, started_at: new Date(Date.now() - 2 * DAY).toISOString() });
  await page.reload();
  await expect(beside.getByRole("link", { name: /^Gewicht/ }).first()).toContainText(/^Gewicht76,0 kg am 15\. Januar/);
  await expect(beside.getByRole("link", { name: /^Sportliche/ })).toHaveText("Sportliche Aktivitätmindestens 280 kcal");
  await expect(total(page, "Heute gegessen")).toContainText("0 / 2.000 kcal");
  await expect(beside.getByRole("link", { name: "Gewicht eintragen" })).toHaveAttribute("href", "/trends/gewicht");
  await beside.getByRole("link", { name: "Aktivität eintragen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Training" })).toBeVisible();
});
