import { type Page, expect, test } from "@playwright/test";
import { areaHref, areas, moduleHref } from "../../ui/bereiche";
import { contrast } from "../support/contrast";
import { expectReadable, signIn } from "../support/konto";

const nav = (page: Page) => page.getByRole("navigation", { name: "Bereiche" });
const tab = (page: Page, name: string) => nav(page).getByRole("link", { name, exact: true });
const view = (page: Page, name: string) => page.getByRole("navigation", { name: "Ansichten" }).getByRole("link", { name, exact: true });
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const account = (page: Page) => page.getByRole("link", { name: "Konto", exact: true });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const tabs = areas.flatMap((area) => area.tabs.map((tab) => ({ area, tab })));
const modulePages = tabs.flatMap(({ area, tab }) => tab.modules.filter(({ href }) => !href).map((module) => ({ area, tab, module, path: moduleHref(tab, module) })));

/** Die größte Schrift aus den Bedienungshilfen des iPhones macht aus 16 Punkten 51. */
const LARGEST = "html { font-size: 51px !important; }";

test("alle Bereiche und Module brauchen eine Anmeldung", async ({ request }) => {
  for (const path of [...tabs.map(({ tab }) => tab.href), "/eintragen", ...modulePages.map(({ path }) => path)]) {
    const answer = await request.get(path);
    expect(answer.url(), path).toMatch(/\/anmelden$/);
  }
});

test("alle fünf Bereiche sind erreichbar, und man sieht, wo man ist", async ({ page }) => {
  await signIn(page);
  await expect(nav(page).getByRole("link")).toHaveCount(5);
  await expect(nav(page).locator("[aria-current]")).toHaveCount(0);
  for (const area of [...areas, areas[0]!]) {
    const { name } = area;
    await tab(page, name).click();
    await expect(title(page, name)).toBeVisible();
    await expect(page).toHaveURL(areaHref(area));
    await expect(tab(page, name)).toHaveAttribute("aria-current", "page");
    await expect(nav(page).locator("[aria-current]")).toHaveCount(1);
  }
  await account(page).click();
  await expect(title(page, "Konto")).toBeVisible();
});

test("jeder Tab ist mit einem Tipp erreichbar und markiert, das Fenster heißt wie er", async ({ page }) => {
  await signIn(page);
  for (const area of areas.filter(({ tabs }) => tabs.length > 1)) {
    await tab(page, area.name).click();
    await expect(page).toHaveURL(areaHref(area));
    for (const { name, href } of [...area.tabs, area.tabs[0]]) {
      // Mit dem Inhalt entstehen die Tabs neu. Ein Klick, der genau in diesen Tausch fällt, ginge verloren.
      await expect(page.getByText("Lädt", { exact: true })).toHaveCount(0);
      await view(page, name).click();
      await expect(page).toHaveURL(href);
      await expect(title(page, area.name)).toBeVisible();
      await expect(view(page, name)).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("navigation", { name: "Ansichten" }).locator("[aria-current]")).toHaveCount(1);
      await expect(tab(page, area.name)).toHaveAttribute("aria-current", "page");
      await expect(page).toHaveTitle(`${name === "Übersicht" ? area.name : name} – Health Tracker`);
    }
  }
  await tab(page, "Wir").click();
  await expect(title(page, "Wir")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Ansichten" })).toHaveCount(0);
});

test("die Tabs bleiben beim Scrollen oben stehen, und auf jeder Seite an derselben Stelle", async ({ page }) => {
  await signIn(page);
  for (const { name, tabs } of areas.filter(({ tabs }) => tabs.length > 1)) {
    const heights = [];
    for (const { href } of tabs) {
      await page.goto(href);
      // Wenn die Werte den Platzhalter ersetzen, sind die Tabs für einen Moment weg.
      await expect(page.getByText("Lädt", { exact: true })).toHaveCount(0);
      heights.push((await view(page, tabs[0].name).boundingBox())!.y);
    }
    expect(Math.max(...heights) - Math.min(...heights), name).toBeLessThan(1);
  }
  await page.goto("/trends");
  await expect(page.locator("nav[data-stuck]")).toHaveCount(0);
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(title(page, "Heute")).not.toBeInViewport();
  await expect(view(page, "Übersicht")).toBeInViewport({ ratio: 1 });
  // Am PC liegt die Leiste der Bereiche oben. Die Tabs kleben darunter, nicht dahinter.
  const [bar, strip] = [(await nav(page).boundingBox())!, (await view(page, "Übersicht").boundingBox())!];
  await expect(page.locator("nav[data-stuck]")).toHaveCount(1);
  if (bar.y < 100) expect(strip.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await view(page, "Übersicht").click();
  await expect(page).toHaveURL("/");
});

test("Sprungziele und Fokus landen nicht hinter den Tabs", async ({ page }) => {
  await signIn(page);
  await page.goto("/trends");
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 });
  await expect(view(page, "Trends")).toBeVisible();
  const gap = () => page.evaluate(() => {
    const target = document.querySelector("main section:last-of-type")!;
    // Platz darunter, damit der Browser das Ziel wirklich bis nach oben holt.
    document.body.style.paddingBottom = "1000px";
    target.scrollIntoView({ block: "start", behavior: "instant" });
    return target.getBoundingClientRect().top - document.querySelector("nav[aria-label=Ansichten]")!.getBoundingClientRect().bottom;
  });
  expect(await gap()).toBeGreaterThanOrEqual(0);
});

test("mit der Tastatur bleibt der Fokus beim Wechseln auf dem Tab", async ({ page }) => {
  await signIn(page);
  // Vorher wäre Enter ein gewöhnlicher Seitenaufruf.
  await page.goto("/tagebuch", { waitUntil: "networkidle" });
  for (const name of ["Gewohnheiten", "Atemübung", "Tagebuch"]) {
    await view(page, name).focus();
    await page.keyboard.press("Enter");
    await expect(view(page, name)).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Lädt", { exact: true })).toHaveCount(0);
    await expect(view(page, name)).toBeFocused();
  }
});

test("die alte Seite „Eintragen“ führt zum Tagebuch", async ({ page }) => {
  await signIn(page);
  await page.goto("/eintragen");
  await expect(page).toHaveURL("/tagebuch");
  await expect(title(page, "Einträge")).toBeVisible();
});

test("nach dem Zurückgehen ist kein falscher Bereich markiert", async ({ page }) => {
  await page.goto("/bausteine");
  await tab(page, "Einträge").click();
  await expect(title(page, "Anmelden")).toBeVisible();
  await page.goBack();
  await expect(title(page, "Bausteine")).toBeVisible();
  await expect(nav(page).locator("[data-marked]")).toHaveCount(0);
});

test("nur mit der Tastatur: direkt zum Inhalt und in jeden Bereich", async ({ page, browserName }) => {
  await signIn(page);
  await page.goto("/");
  const skip = page.getByRole("link", { name: "Zum Inhalt" });
  // Safari springt mit Tab nur zu Links, wenn man es einschaltet. Dort setzen wir den Fokus selbst.
  if (browserName === "chromium") await page.keyboard.press("Tab");
  else await skip.focus();
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#inhalt")).toBeFocused();
  for (const { name } of areas) {
    await tab(page, name).focus();
    expect(await tab(page, name).evaluate((link) => getComputedStyle(link).outlineStyle)).toBe("solid");
    await page.keyboard.press("Enter");
    await expect(title(page, name)).toBeVisible();
    await expect(tab(page, name)).toBeFocused();
  }
});

for (const { area, tab: from, module, path } of modulePages) {
  test(`Modul ${module.name}: hin und zurück`, async ({ page }) => {
    await signIn(page);
    await page.goto(from.href);
    await page.getByRole("main").getByRole("link", { name: module.name }).click();
    await expect(title(page, module.name)).toBeVisible();
    await expect(page).toHaveURL(path);
    await expect(tab(page, area.name)).toHaveAttribute("aria-current", "page");
    for (const point of module.points) await expect(page.getByText(point, { exact: true })).toBeVisible();
    await page.getByRole("link", { name: `Zurück zu ${from.name}` }).click();
    await expect(title(page, area.name)).toBeVisible();
    await expect(page).toHaveURL(from.href);
  });
}

test("unbekannte Adressen führen zurück in die App", async ({ page }) => {
  await signIn(page);
  for (const path of ["/gibt-es-nicht", "/trends/gibt-es-nicht", "/labor"]) {
    expect((await page.goto(path))!.status()).toBe(404);
    await expect(title(page, "Seite nicht gefunden")).toBeVisible();
  }
  await page.getByRole("link", { name: "Zu Heute" }).click();
  await expect(title(page, "Heute")).toBeVisible();
});

test("die Leiste bleibt sichtbar und verdeckt nichts", async ({ page }) => {
  await signIn(page);
  for (const path of ["/", "/trends", "/konto", "/trends/herz", "/trends/jahresrueckblick"]) {
    await page.goto(path);
    // Der Titel wird mit den Werten noch einmal neu gezeichnet. Mitten im Tausch lässt er sich nicht messen, dann kurz darauf noch einmal.
    await expect(async () => {
      const top = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      const bar = (await nav(page).boundingBox())!;
      expect(bar.y + bar.height <= top.y || bar.y >= top.y + top.height, path).toBe(true);
    }).toPass({ timeout: 5_000 });
    // Werte ersetzen ihre Platzhalter erst nach dem Laden. Wird die Seite dabei länger, noch einmal ans Ende scrollen.
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(nav(page)).toBeInViewport({ ratio: 1 });
      const end = await page.getByRole("main").evaluate((main) => {
        const style = getComputedStyle(main);
        return main.getBoundingClientRect().bottom - parseFloat(style.paddingBottom);
      });
      const after = (await nav(page).boundingBox())!;
      expect(end <= after.y || after.y < 100, path).toBe(true);
    }).toPass({ timeout: 5_000 });
  }
});

test("Ziele sind auf dem iPhone groß genug zum Tippen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "gilt für Finger");
  await signIn(page);
  for (const path of ["/", "/trends", "/trends/herz", "/trends/jahresrueckblick"]) {
    await page.goto(path);
    await expect(nav(page)).toBeVisible();
    for (const link of await page.getByRole("link").filter({ visible: true }).all()) {
      const box = (await link.boundingBox())!;
      if (box.y < 0) continue; // „Zum Inhalt“ erscheint erst mit der Tastatur.
      expect(Math.min(box.width, box.height), `${path}: ${await link.textContent()}`).toBeGreaterThanOrEqual(44);
    }
  }
});

for (const width of [320, 393, 832, 1280]) {
  test(`größte Schrift bei ${width} Punkten Breite: nichts ragt heraus`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await signIn(page);
    for (const path of [...tabs.map(({ tab }) => tab.href), "/trends/jahresrueckblick"]) {
      await page.goto(path);
      await page.addStyleTag({ content: LARGEST });
      expect(await overflow(page), path).toBeLessThanOrEqual(0);
      for (const { name } of areas) {
        await expect(tab(page, name)).toBeInViewport({ ratio: 0.99 });
        const cut = await tab(page, name).evaluate((link) => [link, ...link.querySelectorAll("*")].some((part) => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).display !== "inline"));
        expect(cut, `${path}: ${name} ist abgeschnitten`).toBe(false);
      }
      for (const link of await page.getByRole("navigation", { name: "Ansichten" }).getByRole("link").all()) await expect(link).toBeInViewport({ ratio: 0.99 });
    }
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`Bereiche und Module sind gut lesbar: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(page);
    for (const path of ["/trends", "/eintragen/atemuebung", "/wir", "/trends/herz", "/trends/jahresrueckblick", "/gibt-es-nicht"]) {
      await page.goto(path);
      // Werte ersetzen ihre Platzhalter erst nach dem Laden.
      await expect(page.getByRole("main").getByText("Lädt", { exact: true })).toHaveCount(0);
      await expectReadable(page, 2);
    }
  });

  test(`Beschriftung der Leiste bleibt über jedem Inhalt lesbar: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await page.goto("/trends");
    const glass = await nav(page).evaluate((bar) => getComputedStyle(bar).backgroundColor);
    const [, r, g, b, alpha = "1"] = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(glass)!;
    for (const behind of [0, 255]) {
      const mixed = `rgb(${[r, g, b].map((c) => Math.round(Number(alpha) * Number(c) + (1 - Number(alpha)) * behind)).join(", ")})`;
      for (const { name } of areas) {
        const color = await tab(page, name).evaluate((link) => getComputedStyle(link).color);
        expect(contrast(color, mixed), `${name} über ${behind}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}

test("mit „Bewegung reduzieren“ bewegt sich nichts", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await page.goto("/wir");
  await expect(title(page, "Wir")).toBeVisible();
  const moving = await page.evaluate(() => document.getAnimations().filter((animation) => Number(animation.effect?.getComputedTiming().duration) > 1).length);
  expect(moving).toBe(0);
});

test("lädt ohne Fehler in der Konsole", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  for (const { area, tab } of tabs) {
    await page.goto(tab.href, { waitUntil: "networkidle" });
    await expect(title(page, area.name)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("wer von einem Bereich zum Anmelden geschickt wurde, kommt danach hinein", async ({ page }) => {
  await page.goto("/bausteine");
  await tab(page, "Einträge").click();
  await expect(title(page, "Anmelden")).toBeVisible();
  await page.getByLabel("E-Mail").fill(`weiter-${Date.now()}-${Math.random()}@example.test`);
  await page.getByLabel("Passwort").fill("richtiges-passwort");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(title(page, "Heute")).toBeVisible();
  await tab(page, "Einträge").click();
  await expect(title(page, "Einträge")).toBeVisible();
});
