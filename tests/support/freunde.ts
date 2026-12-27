import { randomUUID } from "node:crypto";
import { type Browser, type Page, expect } from "@playwright/test";
import { signIn } from "./konto";

export const region = (page: Page, name: string) => page.getByRole("region", { name });
export const button = (page: Page, label: string, name: string) => page.getByRole("button", { name: `${label}: ${name}`, exact: true });

/** Meldet an und wählt einen Namen. Namen gibt es nur einmal, und alle Tests teilen sich eine Datenbank. */
export async function open(page: Page, name = `f_${randomUUID().replaceAll("-", "").slice(0, 12)}`) {
  const email = await signIn(page);
  await page.goto("/wir/freunde");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(name);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(region(page, "Deine Freunde")).toBeVisible();
  return { name, email };
}

export async function other(browser: Browser, baseURL: string | undefined) {
  const page = await (await browser.newContext({ baseURL })).newPage();
  return { page, ...(await open(page)) };
}

type Someone = { page: Page; name: string };
/** Macht zwei Personen über die Seite „Freunde“ zu Freunden. */
export async function befriend(a: Someone, b: Someone) {
  await a.page.goto("/wir/freunde");
  await region(a.page, "Freunde finden").getByRole("searchbox", { name: "Benutzername" }).fill(b.name);
  await button(a.page, "Anfragen", b.name).click();
  await expect(region(a.page, "Von dir angefragt").getByText(b.name)).toBeVisible();
  await b.page.goto("/wir/freunde");
  await button(b.page, "Annehmen", a.name).click();
  await expect(region(b.page, "Deine Freunde").getByText(a.name)).toBeVisible();
}

/** Gründet eine Gruppe und lädt ein. Offen ist danach bei `a` die Seite der Gruppe. */
export async function found(a: Someone, name: string, metrics: string[], guests: Someone[] = []) {
  await a.page.goto("/wir/gruppe/neu");
  await a.page.getByRole("textbox", { name: "Name der Gruppe" }).fill(name);
  for (const metric of metrics) await a.page.getByRole("switch", { name: metric }).click();
  await a.page.getByRole("button", { name: "Gruppe erstellen" }).click();
  await expect(a.page.getByRole("heading", { level: 1, name })).toBeVisible();
  for (const guest of guests) {
    await button(a.page, "Einladen", guest.name).click();
    await expect(button(a.page, "Zurückziehen", guest.name)).toBeVisible();
  }
  return new URL(a.page.url()).pathname.split("/").at(-1)!;
}

export async function join(guest: Someone, id: string) {
  await guest.page.goto(`/wir/einladung/${id}`);
  await guest.page.getByRole("button", { name: "Beitreten und teilen" }).click();
  await expect(guest.page).toHaveURL(new RegExp(`/wir/gruppe/${id}$`));
}
