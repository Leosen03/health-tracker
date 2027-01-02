import { type Page, expect, test } from "@playwright/test";
import { addTo, expand } from "../support/ernaehrung";
import { expectReadable, signIn } from "../support/konto";

// Mengen in Stück, Scheiben, Dosen und Gläsern. Gespeichert werden immer g oder ml. Die Marken sind erfunden.
const finder = (page: Page) => page.getByRole("group", { name: "Lebensmittel", exact: true });
const sheet = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const energy = (page: Page, name: string) => sheet(page, name).getByRole("group", { name: "Energie" });
const unit = (page: Page, name: string, one: string) => sheet(page, name).getByRole("radio", { name: one, exact: true });

async function pick(page: Page, text: string, list: string, name: string) {
  await finder(page).getByRole("searchbox", { name: "Lebensmittel suchen" }).fill(text);
  await finder(page).getByRole("list", { name: list, exact: true }).getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
  await expect(sheet(page, name)).toBeVisible();
}
async function open(page: Page) {
  await signIn(page);
  await page.goto("/eintragen/ernaehrung");
  await addTo(page, "Mittagessen");
}

test("Käse in Scheiben: Packungsangabe gilt, Plus und Minus zählen, gespeichert werden Gramm", async ({ page }) => {
  await open(page);
  await pick(page, "gouda", "Marken", "Gouda in Scheiben");
  const gouda = sheet(page, "Gouda in Scheiben");
  await expect(unit(page, "Gouda in Scheiben", "Scheibe")).toBeChecked();
  await expect(gouda.getByText("1 Scheibe hat laut Packung 20 g.")).toBeVisible();
  await expect(energy(page, "Gouda in Scheiben")).toHaveText("72 kcal");
  await gouda.getByRole("button", { name: "Mehr" }).click();
  await gouda.getByRole("button", { name: "Mehr" }).click();
  await expect(gouda.getByLabel("Anzahl Scheiben")).toHaveValue("3");
  await expect(energy(page, "Gouda in Scheiben")).toHaveText("216 kcal");
  await gouda.getByRole("button", { name: "Weniger" }).click();
  await gouda.getByRole("button", { name: "Eintragen" }).click();
  await expect(finder(page).getByRole("status").filter({ hasText: "2 Scheiben „Gouda in Scheiben“ (40 g) eingetragen." })).toBeVisible();
});

test("Getränk: Dose, Glas und Milliliter, der Wechsel behält die Menge", async ({ page }) => {
  await open(page);
  await pick(page, "wildfang", "Marken", "Wildfang Energy Drink");
  const name = "Wildfang Energy Drink";
  await expect(unit(page, name, "Dose")).toBeChecked();
  await expect(energy(page, name)).toHaveText("230 kcal");
  await unit(page, name, "Glas").check();
  await expect(sheet(page, name).getByLabel("Anzahl Gläser")).toHaveValue("1");
  await expect(energy(page, name)).toHaveText("92 kcal");
  await unit(page, name, "Milliliter").check();
  await expect(sheet(page, name).getByLabel("Menge in ml")).toHaveValue("200");
  await sheet(page, name).getByRole("slider").fill("400");
  await unit(page, name, "Glas").check();
  await expect(sheet(page, name).getByLabel("Anzahl Gläser")).toHaveValue("2");
});

test("Grundlebensmittel: Anzahl prüfen, halbe Stücke, später als Stück ändern", async ({ page }) => {
  await open(page);
  await pick(page, "banane roh", "Grundlebensmittel", "Banane roh");
  const banana = sheet(page, "Banane roh");
  const count = banana.getByLabel("Anzahl Stück");
  for (const wrong of ["", "0", "zwei", "4000"]) {
    await count.fill(wrong);
    await banana.getByRole("button", { name: "Eintragen" }).click();
    await expect(banana.getByText("Gib eine Anzahl ein, zusammen höchstens 5000 g.")).toBeVisible();
  }
  await count.fill("1,5");
  await expect(banana.getByText("1 Stück sind etwa 120 g, zusammen 180 g.")).toBeVisible();
  await banana.getByRole("button", { name: "Eintragen" }).click();
  await expect(banana).toBeHidden();
  await page.reload();
  await expand(page, "Mittagessen");
  const row = page.getByRole("list", { name: "Mittagessen" }).getByRole("button", { name: /Banane roh/ });
  await row.click();
  const edit = page.getByRole("list", { name: "Mittagessen" });
  await expect(edit.getByLabel("Anzahl Stück")).toHaveValue("1,5");
  await edit.getByLabel("Anzahl Stück").fill("2");
  await edit.getByRole("button", { name: "Speichern" }).click();
  await expect(row).toContainText("240 g");
});

test("Wasser in Flaschen", async ({ page }) => {
  await signIn(page);
  await page.goto("/eintragen/ernaehrung");
  await page.getByRole("button", { name: "Andere Menge" }).click();
  await page.getByRole("radio", { name: "Flasche" }).check();
  await page.getByRole("button", { name: "Mehr", exact: true }).click();
  await page.getByRole("button", { name: "Eintragen", exact: true }).click();
  await expect(page.getByText("1000 ml Wasser eingetragen.").or(page.getByText("1.000 ml Wasser eingetragen."))).toBeVisible();
});

test("bleibt schmal, mit größter Schrift und im Dunkeln lesbar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  await pick(page, "gouda", "Marken", "Gouda in Scheiben");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expectReadable(page, 12);
  }
  await page.addStyleTag({ content: "html { font-size: 51px !important; }" });
  expect(await sheet(page, "Gouda in Scheiben").evaluate((box) => [...box.querySelectorAll("*")].filter((one) => one.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(one).position !== "absolute").length)).toBe(0);
});
