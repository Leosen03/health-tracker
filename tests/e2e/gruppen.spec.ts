import { randomUUID } from "node:crypto";
import { type Page, expect, test } from "@playwright/test";
import { befriend, button, found, join, open, other } from "../support/freunde";
import { agree, expectReadable, problem } from "../support/konto";

const groups = (page: Page) => page.getByRole("list", { name: "Gruppen" });
const metrics = (page: Page) => page.getByRole("list", { name: "Geteilte Messwerte" }).getByRole("listitem");
const members = (page: Page) => page.getByRole("list", { name: "Mitglieder" }).getByRole("listitem");
type Export = { name: string; metrics: string[] }[];
const exported = async (page: Page) => (await (await page.request.get("/konto/export")).json()).daten.groups as Export;

test("gründen, einladen, beitreten und austreten", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await befriend(me, jona);
  await page.goto("/wir");
  await page.getByRole("link", { name: /Gruppe erstellen/ }).click();
  // Vorausgewählt ist nichts, ohne Messwert entsteht keine Gruppe.
  await expect(page.getByRole("switch", { checked: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Name der Gruppe" }).fill("Lauftreff");
  await page.getByRole("button", { name: "Gruppe erstellen" }).click();
  await expect(problem(page)).toHaveText("Wähle mindestens einen Messwert.");
  await expect(page.getByRole("textbox", { name: "Name der Gruppe" })).toHaveValue("Lauftreff");
  const id = await found(me, "Lauftreff", ["Schritte", "Gewicht"], [jona]);
  await expect(metrics(page)).toHaveText([/^Schritte/, /^Gewicht/]);
  await expect(members(page)).toHaveText([new RegExp(`${me.name}.*Du · Leitet die Gruppe`), new RegExp(`${jona.name}.*Eingeladen, sieht noch keine Werte`)]);

  // Vor der Zusage steht alles da: wer dabei ist, was geteilt wird und dass es auch Spätere sehen.
  await jona.page.goto("/wir");
  await jona.page.getByRole("list", { name: "Einladungen" }).getByRole("link", { name: /Lauftreff/ }).click();
  await expect(jona.page.getByRole("heading", { level: 1, name: "Lauftreff" })).toBeVisible();
  await expect(jona.page.getByText(`${me.name} lädt dich in diese Gruppe ein.`)).toBeVisible();
  await expect(members(jona.page)).toHaveText([new RegExp(me.name)]);
  await expect(metrics(jona.page)).toHaveText([/^Schritte/, /^Gewicht.*Nur deine neueste Zahl mit Datum/]);
  const accept = jona.page.getByRole("button", { name: "Beitreten und teilen" });
  const hint = jona.page.getByText("Auch wer später dazukommt, sieht diese Werte.");
  await expect(hint).toBeVisible();
  for (const before of [hint, members(jona.page).last(), metrics(jona.page).last()]) expect((await before.boundingBox())!.y).toBeLessThan((await accept.boundingBox())!.y);
  await accept.click();
  await expect(jona.page).toHaveURL(new RegExp(`/wir/gruppe/${id}$`));
  await expect(members(jona.page)).toHaveCount(2);
  await expect(jona.page.getByRole("textbox", { name: "Name", exact: true })).toHaveCount(0); // Umbenennen kann nur die Leitung.
  await jona.page.goto(`/wir/einladung/${id}`);
  await expect(jona.page).toHaveURL(new RegExp(`/wir/gruppe/${id}$`));

  // „Freund entfernen“ nennt die Gruppe, sie bleibt bestehen.
  await page.goto("/wir/freunde");
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toContain("In gemeinsamen Gruppen ändert sich nichts");
    expect(dialog.message()).toContain("„Lauftreff“");
    return dialog.accept();
  });
  await button(page, "Entfernen", jona.name).click();
  await expect(page.getByText("Ihr seid keine Freunde mehr.")).toBeVisible();
  await page.goto(`/wir/gruppe/${id}`);
  await expect(members(page)).toHaveCount(2);

  // Die Leitung tritt aus, Jona übernimmt.
  page.once("dialog", (dialog) => dialog.accept());
  await button(page, "Gruppe verlassen", "Lauftreff").click();
  await expect(page).toHaveURL(/\/wir$/);
  await expect(groups(page).getByText("Lauftreff")).toHaveCount(0);
  expect(await exported(page)).toEqual([]);
  await jona.page.reload();
  await expect(members(jona.page)).toHaveText([/Du · Leitet die Gruppe/]);
  await jona.page.context().close();
});

test("beim Entfernen eines Freundes steht richtig da, dass nur die Einladung bleibt", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const jona = await other(browser, baseURL);
  await befriend(me, jona);
  await found(me, "Lauftreff", ["Schritte"], [jona]);
  await page.goto("/wir/freunde");
  let question = "";
  page.once("dialog", (dialog) => { question = dialog.message(); return dialog.dismiss(); });
  await button(page, "Entfernen", jona.name).click();
  await expect.poll(() => question).toContain("Die Einladung in „Lauftreff“ bleibt offen.");
  expect(question).not.toContain("Werte voneinander");
  await jona.page.context().close();
});

test("umbenennen, Mitglied entfernen, Einladung zurückziehen und ablehnen", async ({ page, browser, baseURL }) => {
  const me = { page, ...(await open(page)) };
  const [jona, mika] = [await other(browser, baseURL), await other(browser, baseURL)];
  await befriend(me, jona);
  await befriend(me, mika);
  const id = await found(me, "Alt", ["Schritte"], [jona, mika]);
  await expect(page.getByText("Noch ein Platz frei.")).toBeVisible();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Neu");
  await button(page, "Umbenennen", "Alt").click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Neu" })).toBeVisible();

  await mika.page.goto(`/wir/einladung/${id}`);
  await expect(mika.page.getByText("Eine weitere Person ist eingeladen.")).toBeVisible();
  await button(page, "Zurückziehen", mika.name).click();
  await expect(page.getByText("Die Einladung ist zurückgezogen.")).toBeVisible();
  await mika.page.getByRole("button", { name: "Beitreten und teilen" }).click();
  await expect(mika.page.getByRole("heading", { name: "Diese Einladung gilt nicht mehr" })).toBeVisible();
  expect(await exported(mika.page)).toEqual([]);

  await jona.page.goto(`/wir/einladung/${id}`);
  await jona.page.getByRole("button", { name: "Ablehnen" }).click();
  await expect(jona.page).toHaveURL(/\/wir$/);
  await page.reload();
  await button(page, "Einladen", jona.name).click();
  await expect(button(page, "Zurückziehen", jona.name)).toBeVisible();
  await join(jona, id);
  await page.reload();
  page.once("dialog", (dialog) => dialog.accept());
  await button(page, "Entfernen", jona.name).click();
  await expect(page.getByText("Die Person ist nicht mehr in der Gruppe.")).toBeVisible();

  // Wer nicht dabei ist, erfährt auch über die Adresse nichts, und genauso sieht eine erfundene Gruppe aus.
  for (const [path, title] of [[`/wir/gruppe/${id}`, "Du bist nicht in dieser Gruppe"], [`/wir/gruppe/${randomUUID()}`, "Du bist nicht in dieser Gruppe"], [`/wir/einladung/${id}`, "Diese Einladung gilt nicht mehr"], ["/wir/gruppe/unsinn", "Du bist nicht in dieser Gruppe"]] as const) {
    await jona.page.goto(path);
    await expect(jona.page.getByRole("heading", { name: title })).toBeVisible();
    expect(await jona.page.content()).not.toContain(me.name);
  }
  for (const { page: opened } of [jona, mika]) await opened.context().close();
});

test("verlorene Antwort und doppeltes Tippen: Es entsteht eine Gruppe", async ({ page, context }) => {
  await open(page);
  await page.goto("/wir/gruppe/neu");
  await page.getByRole("textbox", { name: "Name der Gruppe" }).fill("Einmalig");
  await page.getByRole("switch", { name: "Schritte" }).click();
  const create = page.getByRole("button", { name: "Gruppe erstellen" });
  await context.setOffline(true);
  await create.click();
  await expect(problem(page)).toContainText("Keine Verbindung.");
  await context.setOffline(false);
  let lost = 0;
  await page.route("**/wir/gruppe/neu", async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await route.fetch({ maxRedirects: 0 }); // Der Server speichert noch, aber die App erfährt es nicht.
    await route.abort();
  });
  await create.click();
  await expect.poll(() => exported(page)).toHaveLength(1);
  await expect(problem(page)).toContainText("Keine Verbindung.");
  await create.dblclick();
  await expect(page.getByRole("heading", { level: 1, name: "Einmalig" })).toBeVisible();
  expect(await exported(page)).toHaveLength(1);
});

test("ohne Benutzernamen führt der Weg zuerst dorthin", async ({ page }) => {
  await open(page);
  await page.goto("/konto/loeschen");
  await page.getByLabel(/Tippe zur Bestätigung/).fill("löschen");
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByText("Alle deine Daten sind gelöscht.")).toBeVisible();
  await page.goto("/");
  await agree(page);
  await page.goto("/wir/gruppe/neu");
  await expect(page.getByRole("heading", { name: "Zuerst ein Benutzername" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gruppe erstellen" })).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar auf kleinen Bildschirmen und mit größter Schrift: ${colorScheme}`, async ({ page, browser, baseURL }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    const me = { page, ...(await open(page, `www${randomUUID().replaceAll("-", "").slice(0, 17)}`)) };
    const jona = await other(browser, baseURL);
    await befriend(me, jona);
    const name = "Donaudampfschifffahrtsgesellschaftskapit"; // 40 Zeichen ohne Stelle zum Umbrechen
    const id = await found(me, name, ["Schritte", "Schlafdauer", "Ruhepuls", "HRV der Apple Watch", "HRV der Garmin-Uhr", "Gewicht", "Gym"], [jona]);
    await expectReadable(page, 20);
    await page.goto("/wir");
    await expectReadable(page, 5);
    await page.goto("/wir/gruppe/neu");
    await expectReadable(page, 15);
    await jona.page.emulateMedia({ colorScheme });
    await jona.page.setViewportSize({ width: 320, height: 568 });
    await jona.page.goto(`/wir/einladung/${id}`);
    await expectReadable(jona.page, 15);
    await jona.page.context().close();
  });
}
