import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { type Page, type Request, expect, test } from "@playwright/test";
import { befriend, button, found, open, other } from "../support/freunde";

// Aufgabe 6.2: Angriff über die laufende App, mit echter Anmeldung und echten Adressen. Was die Datenbank dabei zulässt, prüft tests/unit/angriff-app.test.ts.
const SECRET = `geheim-${randomUUID()}`;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from(SECRET)]);

/** Diese Adressen darf jeder öffnen. Kommt eine dazu, gehört sie bewusst hierher. */
const PUBLIC = ["/anmelden", "/registrieren", "/datenschutz", "/bausteine", "/diagramme", "/grundlebensmittel.json", "/api/status"];
/** Alle Seiten und Adressen der App, aus den Dateien gelesen. So fehlt auch eine neue nicht. */
const addresses = () => {
  const files = execFileSync("git", ["ls-files", "app/**/page.tsx", "app/**/route.ts", "app/page.tsx"], { encoding: "utf8" }).trim().split("\n");
  return [...new Set(files.map((file) => file.replace(/^app/, "").replace(/\/(page\.tsx|route\.ts)$/, "").replace(/\/\([^)]+\)/g, "").replace(/\[[^\]]+\]/g, randomUUID()) || "/"))].sort();
};

/** A legt eine Messung mit Notiz und ein Foto an, genau so wie die Seite es tut. */
async function weigh(page: Page) {
  const { person } = await (await page.request.get("/trends/gewicht/daten")).json();
  const headers = { "x-person": person as string };
  const photo = randomUUID();
  expect((await page.request.put(`/trends/gewicht/fotos/${photo}`, { headers, data: JPEG })).status()).toBe(200);
  const entry = { date: "2026-01-15", weight: 80.4, note: SECRET, photos: { front: photo } };
  const saved = await page.request.put("/trends/gewicht/daten", { headers, data: { entry } });
  expect(saved.status(), await saved.text()).toBe(200);
  return { person: person as string, photo };
}

test("ohne Anmeldung gibt keine Adresse etwas Persönliches heraus", async ({ playwright, baseURL }) => {
  const visitor = await playwright.request.newContext({ baseURL, maxRedirects: 0 });
  const all = addresses();
  expect(all.length).toBeGreaterThan(40);
  const wide: string[] = [];
  await Promise.all(all.filter((path) => !PUBLIC.includes(path)).map(async (path) => {
    const answer = await visitor.get(path);
    const body = await answer.text();
    const sentAway = [302, 303, 307, 308].includes(answer.status()) || [401, 404, 405, 503].includes(answer.status()) || body.includes("/anmelden");
    if (!sentAway) wide.push(`${path} ${answer.status()}`);
  }));
  expect(wide).toEqual([]);
  await visitor.dispose();
});

test("mit fremder Anmeldung: Messung, Foto und Gruppe bleiben zu", async ({ page, browser, baseURL }) => {
  const lea = { page, ...(await open(page)) };
  const mallory = await other(browser, baseURL);
  const { person, photo } = await weigh(page);
  const name = `Runde ${randomUUID().slice(0, 8)}`;
  const group = await found(lea, name, ["Schritte"]);
  // Gegenprobe: Bei Lea selbst stehen die Daten da.
  expect(await (await page.request.get("/trends/gewicht/daten")).text()).toContain(SECRET);
  expect((await (await page.request.get(`/trends/gewicht/fotos/${photo}`)).body()).includes(SECRET)).toBe(true);

  for (const path of ["/trends/gewicht/daten", `/trends/gewicht/fotos/${photo}`, "/trends/gewicht", "/konto/export", `/wir/gruppe/${group}`, `/wir/einladung/${group}`, "/wir", "/wir/freunde"]) {
    const answer = await mallory.page.request.get(path);
    const body = (await answer.body()).toString("utf8");
    expect(body, path).not.toContain(SECRET);
    expect(body, path).not.toContain(name);
    expect(body, path).not.toContain(lea.name);
  }
  // Schreiben mit der abgefangenen Kennung von Lea.
  const headers = { "x-person": person };
  expect((await mallory.page.request.put("/trends/gewicht/daten", { headers, data: { entry: { date: "2026-01-15", weight: 50 }, was: "2026-01-15" } })).status()).toBe(409);
  expect((await mallory.page.request.delete("/trends/gewicht/daten?tag=2026-01-15", { headers })).status()).toBe(409);
  expect((await mallory.page.request.put(`/trends/gewicht/fotos/${photo}`, { headers, data: JPEG })).status()).toBe(409);
  expect(await (await page.request.get("/trends/gewicht/daten")).text()).toContain(SECRET);
  expect((await (await page.request.get(`/trends/gewicht/fotos/${photo}`)).body()).includes(SECRET)).toBe(true);
});

test("eine abgefangene Anfrage lässt sich nicht mit fremder Anmeldung oder von einer fremden Website nachspielen", async ({ page, browser, playwright, baseURL }) => {
  const lea = { page, ...(await open(page)) };
  const freund = await other(browser, baseURL);
  await befriend(lea, freund);
  const group = await found(lea, "Vorher", ["Schritte"], [freund]);

  // Lea benennt um, die Anfrage wird mitgeschnitten.
  const caught = page.waitForRequest((request) => request.method() === "POST" && Boolean(request.headers()["next-action"]));
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Umbenannt");
  await button(page, "Umbenennen", "Vorher").click();
  const request: Request = await caught;
  await expect(page.getByRole("heading", { level: 1, name: "Umbenannt" })).toBeVisible();
  const forged = request.postData()!.replace("Umbenannt", "Gekapert");
  expect(forged).toContain("Gekapert");
  const { "next-action": action, "content-type": type } = request.headers();
  const headers = { "next-action": action!, "content-type": type!, accept: "text/x-component", origin: baseURL! };
  const address = `/wir/gruppe/${group}`;
  const nameNow = async () => {
    await page.reload();
    return page.getByRole("heading", { level: 1 }).textContent();
  };

  await freund.page.request.post(address, { headers, data: forged });
  expect(await nameNow(), "eingeladener Freund").toBe("Umbenannt");

  const visitor = await playwright.request.newContext({ baseURL, maxRedirects: 0 });
  await visitor.post(address, { headers, data: forged });
  await visitor.dispose();
  expect(await nameNow(), "ohne Anmeldung").toBe("Umbenannt");

  await page.request.post(address, { headers: { ...headers, origin: "https://boese.example" }, data: forged });
  expect(await nameNow(), "fremde Website mit der Anmeldung von Lea").toBe("Umbenannt");

  // Gegenprobe: Von der eigenen Seite aus wirkt genau dieselbe Anfrage.
  await page.request.post(address, { headers, data: forged });
  expect(await nameNow()).toBe("Gekapert");
});
