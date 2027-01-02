import { type Locator, type Page, expect, test } from "@playwright/test";
import { DAY, addTo, closeSheets, expand, own, showOwn, writer } from "../support/ernaehrung";
import { expectReadable, signIn } from "../support/konto";

// Rezepte und Einkaufsliste. Alle Produkte, Rezepte und Mengen sind erfunden, jedes Konto ist neu und leer.
const PATH = "/eintragen/ernaehrung";
const RECIPES = `${PATH}/rezepte`;
const LARGEST = "html { font-size: 51px !important; }";

const day = (page: Page) => page.getByRole("region", { name: "Heute", exact: true });
const entries = (page: Page) => day(page).getByRole("group", { name: "Mahlzeiten" });
const total = (page: Page, name: string) => day(page).getByRole("group", { name, exact: true });
const recipes = (page: Page) => page.getByRole("region", { name: "Rezepte" });
const card = (page: Page, name = "Porridge") => recipes(page).getByRole("button", { name: new RegExp(`^${name}`) });
const sheet = (page: Page, name = "Porridge") => page.getByRole("dialog", { name, exact: true });
const item = (page: Page, number: number) => page.getByRole("group", { name: `Zutat ${number}`, exact: true });
const shopping = (page: Page) => page.getByRole("list", { name: "Einkaufsliste" });

async function open(page: Page) {
  await signIn(page);
  await page.goto(PATH);
  await expect(page.getByRole("heading", { level: 2, name: "Heute" })).toBeVisible();
}

/** Über den Tab, wie von Hand. */
async function showRecipes(page: Page) {
  await page.getByRole("navigation", { name: "Ansichten" }).getByRole("link", { name: "Rezepte" }).click();
  await expect(page).toHaveURL(RECIPES);
  await expect(recipes(page)).toBeVisible();
}

async function openRecipe(page: Page, name = "Porridge") {
  await card(page, name).click();
  await expect(sheet(page, name)).toBeVisible();
}

async function editRecipe(page: Page, name = "Porridge") {
  await openRecipe(page, name);
  await sheet(page, name).getByRole("link", { name: "Rezept ändern" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Rezept ändern" })).toBeVisible();
}

async function createFood(page: Page, values: Record<string, string>, ml = false) {
  await showOwn(page);
  await own(page).getByRole("link", { name: "Produkt anlegen" }).click();
  for (const [label, text] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(text);
  if (ml) await page.getByLabel("je 100 ml").check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ernährung" })).toBeVisible();
}

/** Haferflocken mit kcal, Hafermilch ohne. */
async function createFoods(page: Page) {
  await createFood(page, { Name: "Haferflocken", "Energie in kcal": "370", "Eiweiß in g": "13,5", "Fett in g": "7", "Kohlenhydrate in g": "58" });
  await createFood(page, { Name: "Hafermilch", "Eiweiß in g": "1" }, true);
}

async function createRecipe(page: Page, name: string, portions: string, items: [product: string, amount: string][]) {
  await showRecipes(page);
  await recipes(page).getByRole("link", { name: "Rezept anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Rezept anlegen" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Portionen", { exact: true }).fill(portions);
  for (const [index, [product, amount]] of items.entries()) {
    if (index > 0) await page.getByRole("button", { name: "Zutat hinzufügen" }).click();
    await item(page, index + 1).getByLabel("Produkt").selectOption({ label: product });
    await item(page, index + 1).getByLabel(/^Menge/).fill(amount);
  }
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(card(page, name)).toBeVisible();
}

/** Porridge für zwei Portionen: 80 g Haferflocken und 300 ml Hafermilch. */
async function porridge(page: Page) {
  await createFoods(page);
  await createRecipe(page, "Porridge", "2", [["Haferflocken", "80"], ["Hafermilch", "300"]]);
}

/** Im offenen Blatt eines Rezepts. Klappt es, geht es im Kalorientracker weiter. */
async function eat(page: Page, portions: string, name = "Porridge") {
  await sheet(page, name).getByLabel("Portionen").fill(portions);
  await sheet(page, name).getByRole("button", { name: "Frühstück" }).click();
}

test("braucht eine Anmeldung", async ({ request }) => {
  for (const path of [RECIPES, `${PATH}/rezept`, `${PATH}/rezept/00000000-0000-4000-8000-0000000000d1`, `${PATH}/einkauf`]) expect((await request.get(path)).url()).toMatch(/\/anmelden$/);
});

test("ohne Rezepte und ohne eigene Produkte: Hinweise, wie es weitergeht", async ({ page }) => {
  await open(page);
  await showRecipes(page);
  await expect(recipes(page).getByRole("heading", { name: "Noch keine Rezepte" })).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(recipes(page).getByRole("link", { name: "Einkaufsliste" })).toBeVisible();
  await recipes(page).getByRole("link", { name: "Rezept anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Noch keine eigenen Produkte" })).toBeVisible();
  // Mit der Adresse springt die neue Seite nach oben. Mitten in einem Klick träfe das Loslassen etwas anderes.
  await expect(page).toHaveURL(`${PATH}/rezept`);
  await page.getByRole("link", { name: "Produkt anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Produkt anlegen" })).toBeVisible();
});

test("anlegen und ändern: Meldungen je Feld, Fokus aufs erste, behaltene Zutaten bleiben", async ({ page }) => {
  await open(page);
  await createFoods(page);
  await showRecipes(page);
  await recipes(page).getByRole("link", { name: "Rezept anlegen" }).click();
  await expect(page.getByLabel("Portionen", { exact: true })).toHaveValue("1");
  await page.getByLabel("Portionen", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Name", { exact: true })).toHaveAccessibleDescription("Gib einen Namen ein.");
  await expect(page.getByLabel("Portionen", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(item(page, 1).getByLabel("Produkt")).toHaveAccessibleDescription("Wähl ein Produkt.");
  await expect(item(page, 1).getByLabel("Menge")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Name", { exact: true }).fill("Porridge");
  await page.getByLabel("Portionen", { exact: true }).fill("2");
  await item(page, 1).getByLabel("Produkt").selectOption({ label: "Haferflocken" });
  await expect(item(page, 1).getByLabel("Menge in g")).toHaveAttribute("inputmode", "decimal");
  await item(page, 1).getByLabel("Menge in g").fill("80");
  await page.getByRole("button", { name: "Zutat hinzufügen" }).click();
  await expect(item(page, 2).getByLabel("Produkt")).toBeFocused();
  await item(page, 2).getByLabel("Produkt").selectOption({ label: "Hafermilch" });
  await item(page, 2).getByLabel("Menge in ml").fill("300");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();

  await expect(card(page)).toHaveAccessibleName("Porridge mindestens 148 kcal je Portion");
  await editRecipe(page);
  await expect(page.getByLabel("Portionen", { exact: true })).toHaveValue("2");
  await expect(item(page, 1).getByLabel("Produkt")).toHaveValue("keep");
  await expect(item(page, 2).getByLabel("Menge in ml")).toHaveValue("300");
  await page.getByRole("button", { name: "Zutat 2 entfernen" }).click();
  await expect(item(page, 2)).toHaveCount(0);
  await expect(item(page, 1).getByLabel("Produkt")).toBeFocused();
  await page.getByLabel("Portionen", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(card(page)).toHaveAccessibleName("Porridge 296 kcal je Portion");

  // Ein geändertes Produkt ändert das gespeicherte Rezept nicht.
  await page.goto(PATH);
  await showOwn(page);
  await own(page).getByRole("link", { name: "Haferflocken" }).click();
  await page.getByLabel("Energie in kcal", { exact: true }).fill("400");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await showRecipes(page);
  await expect(card(page)).toHaveAccessibleName("Porridge 296 kcal je Portion");

  await editRecipe(page);
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe("„Porridge“ löschen? Das lässt sich nicht rückgängig machen.");
    void dialog.accept();
  });
  await page.getByRole("button", { name: "Rezept löschen" }).click();
  await expect(recipes(page).getByRole("heading", { name: "Noch keine Rezepte" })).toBeVisible();
});

test("eintragen: eine Zeile je Rezept, aufgeklappt die Zutaten, ändern, löschen und alles löschen", async ({ page }) => {
  await open(page);
  await day(page).getByRole("button", { name: "Ein Glas mehr" }).click();
  await expect(day(page).getByRole("status").filter({ hasText: "250 ml Wasser eingetragen." })).toBeVisible();
  await porridge(page);

  await openRecipe(page);
  const portions = sheet(page).getByLabel("Portionen");
  await expect(portions).toHaveValue("1");
  await expect(sheet(page).getByRole("list", { name: "Zutaten" }).getByRole("listitem")).toHaveText(["Haferflocken40 g", "Hafermilch150 ml"]);
  await eat(page, "0,25");
  await expect(portions).toHaveAttribute("aria-invalid", "true");
  await expect(portions).toBeFocused();
  await portions.fill("1,5");
  await expect(sheet(page).getByRole("heading", { name: "Zutaten für 1,5 Portionen" })).toBeVisible();
  await expect(sheet(page).getByRole("list", { name: "Zutaten" }).getByRole("listitem")).toHaveText(["Haferflocken60 g", "Hafermilch225 ml"]);
  await eat(page, "1,5");

  // Danach steht man im Kalorientracker, und die Mahlzeit ist aufgeklappt.
  await expect(page).toHaveURL(`${PATH}?mahlzeit=breakfast`);
  await expect(entries(page).getByRole("button", { name: /^Frühstück(?!:)/ })).toHaveAttribute("aria-expanded", "true");
  await expect(entries(page).getByRole("button", { name: /^Frühstück(?!:)/ })).toBeFocused();
  await expect(entries(page).getByRole("button", { name: /^Frühstück(?!:)/ })).toBeInViewport();

  await expect(entries(page).getByRole("listitem")).toHaveCount(1);
  const group = entries(page).getByRole("button", { name: /Porridge/ });
  await expect(group).toHaveText("Porridge2 Zutatenmindestens 222 kcal");
  await expect(total(page, "Heute gegessen")).toContainText("mindestens 222 kcal");
  await expect(total(page, "Heute gegessen")).toContainText("1 Eintrag ohne Angabe");
  await expect(total(page, "Wasser")).toContainText("0,25 L");

  await group.click();
  await expect(group).toHaveAttribute("aria-expanded", "true");
  const parts = entries(page).getByRole("list", { name: "Zutaten von Porridge" });
  await expect(parts.getByRole("listitem")).toHaveCount(2);
  await expect(parts.getByRole("button", { name: /Haferflocken/ })).toHaveText("Haferflocken60 g222 kcal");
  await expect(parts.getByRole("button", { name: /Hafermilch/ })).toHaveText("Hafermilch225 mlkcal: keine Angabe");

  const oats = parts.getByRole("button", { name: /Haferflocken/ });
  await oats.click();
  await parts.getByRole("radio", { name: "Gramm" }).check();
  await parts.getByLabel("Menge in g").fill("100");
  await parts.getByRole("button", { name: "Speichern" }).click();
  await expect(oats).toHaveText("Haferflocken100 g370 kcal");
  await expect(oats).toBeFocused();
  await expect(group).toHaveText("Porridge2 Zutatenmindestens 370 kcal");

  await parts.getByRole("button", { name: /Hafermilch/ }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await parts.getByRole("button", { name: "Löschen", exact: true }).click();
  await expect(day(page).getByRole("status").filter({ hasText: "„Hafermilch“ gelöscht." })).toBeVisible();
  await expect(entries(page).getByRole("button", { name: /^Frühstück(?!:)/ })).toBeFocused();
  await expect(group).toHaveText("Porridge1 Zutat370 kcal");

  page.once("dialog", (dialog) => void dialog.dismiss());
  await entries(page).getByRole("button", { name: "Alles löschen" }).click();
  await expect(group).toBeVisible();
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe("„Porridge“ löschen? Das lässt sich nicht rückgängig machen.");
    void dialog.accept();
  });
  await entries(page).getByRole("button", { name: "Alles löschen" }).click();
  await expect(day(page).getByRole("status").filter({ hasText: "„Porridge“ gelöscht." })).toBeVisible();
  await expect(entries(page).getByRole("button", { name: /^Frühstück(?!:)/ })).toBeFocused();
  await expect(entries(page).getByRole("listitem")).toHaveCount(0);
  await expect(total(page, "Wasser")).toContainText("0,25 L");
  await expect(total(page, "Heute gegessen")).toContainText("0 kcal");
});

test("unter „Zuletzt gegessen“ steht das Rezept, nicht seine Zutaten, und lässt sich von dort noch einmal eintragen", async ({ page }) => {
  await open(page);
  await porridge(page);
  await openRecipe(page);
  await eat(page, "1");
  await expect(entries(page)).toContainText("Porridge");
  await page.goto(PATH);
  await expand(page, "Frühstück");
  await expect(entries(page)).toContainText("Porridge");
  await addTo(page, "Snacks");
  const lately = page.getByRole("list", { name: "Zuletzt gegessen" });
  await expect(lately.getByRole("listitem")).toHaveText([/^PorridgeRezept, .* je Portion/]);
  await lately.getByRole("button", { name: /^Porridge/ }).click();
  await sheet(page).getByRole("button", { name: "Snacks" }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "1 Portion „Porridge“ bei Snacks eingetragen." })).toBeVisible();
  await expect(lately.getByRole("listitem")).toHaveCount(1);
  await closeSheets(page);
  await expect(entries(page).getByRole("list", { name: "Snacks" })).toContainText("Porridge");
});

test("Einkaufsliste: hinzufügen, abhaken, Abgehaktes unten und entfernen, ein Rezept auf die Liste", async ({ page }) => {
  await open(page);
  await porridge(page);
  await openRecipe(page);
  await sheet(page).getByLabel("Portionen").fill("4");
  await sheet(page).getByRole("button", { name: "Auf die Einkaufsliste" }).click();
  await expect(sheet(page).getByRole("status")).toHaveText("4 Portionen „Porridge“ auf der Einkaufsliste.");
  await page.goto(PATH);
  await expect(entries(page).getByText("Noch nichts eingetragen", { exact: true })).toHaveCount(4);

  await showRecipes(page);
  await recipes(page).getByRole("link", { name: "Einkaufsliste" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Einkaufsliste" })).toBeVisible();
  await expect(shopping(page).getByRole("listitem")).toHaveText(["Haferflocken160 g", "Hafermilch600 ml"]);
  await expect(page.getByRole("button", { name: "Abgehaktes entfernen" })).toHaveCount(0);

  const field = page.getByLabel("Was fehlt?");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("Äpfel");
  await field.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "„Äpfel“ hinzugefügt." })).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(shopping(page).getByRole("listitem")).toHaveCount(3);

  const oats = shopping(page).getByRole("checkbox", { name: /Haferflocken/ });
  await oats.check();
  await expect(oats).toBeChecked();
  await expect(shopping(page).getByRole("listitem").last()).toContainText("Haferflocken");
  await page.reload();
  await expect(shopping(page).getByRole("checkbox", { name: /Haferflocken/ })).toBeChecked();
  await expect(shopping(page).getByRole("listitem").last()).toContainText("Haferflocken");

  await page.getByRole("button", { name: "Abgehaktes entfernen" }).click();
  await expect(shopping(page).getByRole("listitem")).toHaveText(["Hafermilch600 ml", "Äpfel"]);
  await expect(page.getByRole("button", { name: "Abgehaktes entfernen" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Auf der Liste" })).toBeFocused();
  await page.getByRole("link", { name: "Zurück zu Rezepte" }).click();
  await expect(card(page)).toBeVisible();
});

/** Legt Rezepte an der App vorbei an, wie sie die Datenbank kennt. */
async function seed(page: Page, email: string, rows: { name: string; kcal: number | null; meal?: string; minutes?: number; vegetarian?: boolean }[]) {
  const { post } = await writer(page.request, email);
  const food = crypto.randomUUID();
  for (const { name, kcal, meal = null, minutes = null, vegetarian = null } of rows) {
    const id = crypto.randomUUID();
    const product = kcal === null ? food : crypto.randomUUID();
    await post("foods", { id: product, name: `Zutat für ${name}`, unit: "g", kcal, protein: 10, fat: 5, carbohydrates: 20 });
    await post("rpc/save_recipe", { p_id: id, p_name: name, p_portions: 1, p_items: [{ id: crypto.randomUUID(), food: product, amount: 100 }], p_meal: meal, p_minutes: minutes, p_vegetarian: vegetarian });
  }
}

test("Reihen nach Mahlzeit, Suche und Filter, auch für Rezepte ohne Angaben", async ({ page }) => {
  await seed(page, await signIn(page), [
    { name: "Apfel-Porridge", kcal: 400, meal: "breakfast", minutes: 10, vegetarian: true }, { name: "Hähnchen-Wrap", kcal: 700, meal: "lunch", minutes: 25, vegetarian: false },
    { name: "Linsensuppe", kcal: 300, meal: "dinner", minutes: 40, vegetarian: true }, { name: "Altes Rezept", kcal: null },
  ]);
  await page.goto(RECIPES);
  await expect(recipes(page).getByRole("heading", { level: 2 })).toHaveText(["Frühstück", "Mittag- und Abendessen", "Ohne Mahlzeit"]);
  await expect(recipes(page).getByRole("listitem")).toHaveCount(4);
  // Nur die Reihe schiebt sich zur Seite, nie die ganze Seite.
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect(card(page, "Apfel-Porridge")).toHaveAccessibleName("Apfel-Porridge 400 kcal je Portion Vegetarisch");
  await expect(card(page, "Altes Rezept")).toHaveAccessibleName("Altes Rezept kcal: keine Angabe");

  const search = page.getByRole("searchbox", { name: "Rezepte suchen" });
  await search.fill("altes");
  await expect(recipes(page).getByRole("listitem")).toHaveCount(1);
  await expect(recipes(page).getByRole("status")).toHaveText("1 Rezept");
  await search.fill("Pizza");
  await expect(recipes(page).getByRole("status")).toHaveText("Kein Rezept passt dazu.");
  await page.getByRole("button", { name: "Suche leeren" }).click();
  await expect(search).toBeFocused();
  await expect(recipes(page).getByRole("listitem")).toHaveCount(4);

  await recipes(page).getByRole("button", { name: "Filter" }).click();
  const filter = page.getByRole("dialog", { name: "Filter" });
  await filter.getByRole("button", { name: "Vegetarisch" }).click();
  await expect(filter.getByRole("button", { name: "Vegetarisch" })).toHaveAttribute("aria-pressed", "true");
  await filter.getByRole("button", { name: "2 Rezepte anzeigen" }).click();
  await closeSheets(page);
  await expect(recipes(page).getByRole("button", { name: "Filter, 1 aktiv" })).toBeFocused();
  await expect(recipes(page).getByRole("listitem")).toHaveCount(2);
  // Das alte Rezept verschwindet nicht still.
  await expect(recipes(page).getByText("Bei 1 Rezept fehlt eine Angabe dazu")).toBeVisible();
  await page.getByRole("button", { name: "Alle Rezepte zeigen" }).click();
  await expect(recipes(page).getByRole("listitem")).toHaveCount(4);
});

test("über das Plus einer Mahlzeit an einem früheren Tag: Tag und Mahlzeit gehen mit", async ({ page }) => {
  await seed(page, await signIn(page), [{ name: "Porridge", kcal: 200 }]);
  const yesterday = new Date(Date.now() - DAY).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  await page.goto(`${PATH}?tag=${yesterday}`);
  await addTo(page, "Abendessen");
  await page.getByRole("dialog", { name: "Abendessen" }).getByRole("button", { name: "Rezepte", exact: true }).click();
  const list = page.getByRole("dialog", { name: "Abendessen" }).getByRole("list", { name: "Rezepte" });
  await page.getByRole("searchbox", { name: "Rezepte suchen" }).fill("pizza");
  await expect(page.getByText("Kein Rezept passt dazu.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Rezepte suchen" }).fill("porr");
  await list.getByRole("button", { name: /^Porridge/ }).click();
  await expect(sheet(page)).toContainText("Für gestern.");
  await expect(sheet(page).getByRole("button", { name: "Abendessen" })).toHaveAttribute("data-look", "primary");
  await sheet(page).getByRole("button", { name: "Abendessen" }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page).toHaveURL(`${PATH}?tag=${yesterday}`);
  await closeSheets(page);
  const group = page.getByRole("region", { name: "Gestern", exact: true }).getByRole("group", { name: "Mahlzeiten" });
  await expect(group.getByRole("button", { name: /Porridge/ })).toBeVisible();
  await expect(group.getByRole("button", { name: /^Abendessen(?!:)/ })).toHaveAttribute("aria-expanded", "true");
  // Heute ist davon nichts zu sehen.
  await page.goto(PATH);
  await expect(entries(page).getByText("Noch nichts eingetragen", { exact: true })).toHaveCount(4);
});

test("Tag und Mahlzeit bleiben, wenn man zwischendurch das Rezept ändert, eins anlegt oder die Einkaufsliste ansieht", async ({ page }) => {
  await seed(page, await signIn(page), [{ name: "Porridge", kcal: 200 }]);
  const yesterday = new Date(Date.now() - DAY).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const from = `${RECIPES}?tag=${yesterday}&mahlzeit=dinner`;
  await page.goto(from);
  await editRecipe(page);
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page).toHaveURL(from);
  await recipes(page).getByRole("link", { name: "Einkaufsliste" }).click();
  await page.getByRole("link", { name: "Zurück zu Rezepte" }).click();
  await expect(page).toHaveURL(from);
  await recipes(page).getByRole("link", { name: "Rezept anlegen" }).click();
  await page.getByRole("link", { name: "Zurück zu Rezepte" }).click();
  await expect(page).toHaveURL(from);
  await openRecipe(page);
  await expect(sheet(page)).toContainText("Für gestern.");
});

test("Mahlzeit, Dauer und „Vegetarisch“: eintragen, Meldung bei falscher Dauer, wieder leeren", async ({ page }) => {
  await open(page);
  await porridge(page);
  await expect(recipes(page).getByRole("heading", { level: 2 })).toHaveText(["Ohne Mahlzeit"]);
  await editRecipe(page);
  const time = page.getByLabel("Dauer in Minuten");
  await expect(page.getByLabel("Mahlzeit")).toHaveValue("");
  await page.getByLabel("Mahlzeit").selectOption({ label: "Frühstück" });
  await page.getByLabel("Vegetarisch").selectOption({ label: "Ja" });
  await time.fill("0");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(time).toBeFocused();
  await expect(time).toHaveAccessibleDescription("Gib ganze Minuten von 1 bis 1440 ein oder lass das Feld leer.");
  await time.fill("15");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(recipes(page).getByRole("heading", { level: 2 })).toHaveText(["Frühstück"]);
  await expect(card(page)).toHaveAccessibleName("Porridge mindestens 148 kcal je Portion Vegetarisch");
  await openRecipe(page);
  await expect(sheet(page)).toContainText("mindestens 148 kcal je Portion, 15 Minuten");
  await closeSheets(page);

  await editRecipe(page);
  await expect(page.getByLabel("Mahlzeit")).toHaveValue("breakfast");
  await expect(time).toHaveValue("15");
  // „Nein“ ist etwas anderes als keine Angabe und bleibt beim nächsten Speichern stehen.
  await page.getByLabel("Vegetarisch").selectOption({ label: "Nein" });
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(card(page)).toHaveAccessibleName("Porridge mindestens 148 kcal je Portion");
  await editRecipe(page);
  await expect(page.getByLabel("Vegetarisch")).toHaveValue("no");
  await page.getByLabel("Mahlzeit").selectOption({ label: "Keine Angabe" });
  await time.fill("");
  await page.getByLabel("Vegetarisch").selectOption({ label: "Keine Angabe" });
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(recipes(page).getByRole("heading", { level: 2 })).toHaveText(["Ohne Mahlzeit"]);
  await expect(card(page)).toHaveAccessibleName("Porridge mindestens 148 kcal je Portion");
});

test("ohne Internet springt der Haken zurück, und eine Meldung sagt es", async ({ page, context }) => {
  await open(page);
  await page.goto(`${PATH}/einkauf`);
  await page.getByLabel("Was fehlt?").fill("Brot");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(shopping(page).getByRole("listitem")).toHaveCount(1);
  await context.setOffline(true);
  await shopping(page).getByRole("checkbox", { name: "Brot" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Keine Verbindung.");
  await expect(shopping(page).getByRole("checkbox", { name: "Brot" })).not.toBeChecked();
  await context.setOffline(false);
});

test("geht die Antwort beim Eintragen verloren: derselbe Versuch bleibt ein Eintrag", async ({ page }) => {
  await open(page);
  await porridge(page);
  let lost = 0;
  await page.route(`**${RECIPES}`, async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await route.fetch(); // Der Server speichert noch, aber die App erfährt es nicht.
    await route.abort();
  });
  await openRecipe(page);
  await eat(page, "1");
  await expect(sheet(page).getByRole("alert")).toContainText("Keine Verbindung.");
  // Gescheitert ist der Knopf, nicht das Feld.
  await expect(sheet(page).getByLabel("Portionen")).not.toHaveAttribute("aria-invalid", "true");
  // Auch nach dem Schließen und Öffnen ist es noch derselbe Versuch.
  await closeSheets(page);
  await openRecipe(page);
  await expect(sheet(page).getByRole("alert")).toHaveCount(0);
  await eat(page, "1");
  await expect(entries(page).getByRole("listitem")).toHaveCount(1);
  await expect(entries(page).getByRole("button", { name: /Porridge/ })).toHaveText("Porridge2 Zutatenmindestens 148 kcal");

  // Ein neuer Versuch ist ein neuer Eintrag.
  await showRecipes(page);
  await openRecipe(page);
  await eat(page, "2");
  await expect(entries(page).getByRole("listitem")).toHaveCount(2);
});

test("geht die Antwort beim Ändern verloren: ein zweites Speichern vertauscht keine Zutaten", async ({ page }) => {
  await open(page);
  await porridge(page);
  await page.goto(PATH);
  await createFood(page, { Name: "Salz", "Energie in kcal": "0" });
  await showRecipes(page);
  await editRecipe(page);
  await page.getByRole("button", { name: "Zutat 1 entfernen" }).click();
  await page.getByRole("button", { name: "Zutat hinzufügen" }).click();
  await item(page, 2).getByLabel("Produkt").selectOption({ label: "Salz" });
  await item(page, 2).getByLabel(/^Menge/).fill("2");
  let lost = 0;
  await page.route(`**${PATH}/rezept/*`, async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await route.fetch({ maxRedirects: 0 }); // Der Server speichert noch, aber die App erfährt es nicht.
    await route.abort();
  });
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Keine Verbindung.");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(card(page)).toBeVisible();
  expect(lost).toBe(1);
  await editRecipe(page);
  await expect(page.getByRole("group", { name: /^Zutat \d/ })).toHaveCount(2);
  await expect(item(page, 1).getByLabel("Produkt").locator("option:checked")).toHaveText("Hafermilch (wie gespeichert)");
  await expect(item(page, 1).getByLabel("Menge in ml")).toHaveValue("300");
  await expect(item(page, 2).getByLabel("Produkt").locator("option:checked")).toHaveText("Salz (wie gespeichert)");
  await expect(item(page, 2).getByLabel("Menge in g")).toHaveValue("2");
});

test("das zweite Konto sieht keine fremden Rezepte und keine fremde Einkaufsliste", async ({ page, browser, baseURL }) => {
  await open(page);
  await porridge(page);
  await openRecipe(page);
  await sheet(page).getByRole("button", { name: "Auf die Einkaufsliste" }).click();
  await expect(sheet(page).getByRole("status")).toBeVisible();
  await closeSheets(page);
  await editRecipe(page);
  const address = page.url();

  const other = await (await browser.newContext({ baseURL })).newPage();
  await open(other);
  await showRecipes(other);
  await expect(recipes(other).getByRole("heading", { name: "Noch keine Rezepte" })).toBeVisible();
  await other.goto(address);
  await expect(other.getByRole("heading", { level: 1, name: "Rezept ändern" })).toBeHidden();
  await expect(other.getByText("Porridge")).toHaveCount(0);
  await other.goto(`${PATH}/einkauf`);
  await expect(other.getByRole("heading", { name: "Die Liste ist leer" })).toBeVisible();
  await expect(other.getByText("Haferflocken")).toHaveCount(0);
  await other.context().close();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar und bei größter Schrift ohne Überlauf: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    await createFoods(page);
    const name = "Gemüsesuppe mit sehr langem Namen";
    await createRecipe(page, name, "4", [["Haferflocken", "120"], ["Hafermilch", "800"]]);
    await expectReadable(page, 8);
    await openRecipe(page, name);
    await expectReadable(page, 18);
    const style = await page.addStyleTag({ content: LARGEST });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await sheet(page, name).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBeLessThanOrEqual(0);
    await style.evaluate((element) => (element as HTMLElement).remove());
    await eat(page, "1", name);
    // Nach dem Eintragen ist die Mahlzeit aufgeklappt.
    await entries(page).getByRole("button", { name: /Gemüsesuppe/ }).click();
    await expectReadable(page, 30);
    await page.addStyleTag({ content: LARGEST });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.goto(`${PATH}/rezept`);
    await page.getByRole("button", { name: "Speichern", exact: true }).click();
    await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
    await expectReadable(page, 8);
    await page.addStyleTag({ content: LARGEST });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.goto(`${PATH}/einkauf`);
    await page.getByLabel("Was fehlt?").fill("Haferflocken aus dem Bioladen um die Ecke");
    await page.getByRole("button", { name: "Hinzufügen" }).click();
    await shopping(page).getByRole("checkbox").first().check();
    await expect(page.getByRole("button", { name: "Abgehaktes entfernen" })).toBeVisible();
    await expectReadable(page, 5);
    await page.addStyleTag({ content: LARGEST });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("Tippflächen sind groß genug", async ({ page, isMobile }) => {
  test.skip(!isMobile, "gilt für Finger");
  await open(page);
  await porridge(page);
  const check = async (targets: Locator[]) => {
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
  };
  await check([card(page), page.getByRole("searchbox"), recipes(page).getByRole("button", { name: "Filter" }), recipes(page).getByRole("link", { name: "Rezept anlegen" })]);
  await openRecipe(page);
  await check([
    ...["Frühstück", "Mittagessen", "Abendessen", "Snacks", "Auf die Einkaufsliste"].map((name) => sheet(page).getByRole("button", { name })),
    sheet(page).getByRole("link", { name: "Rezept ändern" }), sheet(page).getByLabel("Portionen"),
  ]);
  await page.goto(`${PATH}/einkauf`);
  await page.getByLabel("Was fehlt?").fill("Brot");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  const row = (await shopping(page).getByRole("listitem").first().locator("label").boundingBox())!;
  expect(row.height).toBeGreaterThanOrEqual(44);
});
