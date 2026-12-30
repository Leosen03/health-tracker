import { type Page, expect, test } from "@playwright/test";
import { localDay } from "../../diagramme/zeitraum";
import { shiftDay } from "../../heute/rechnen";
import { toInstant } from "../../tagebuch/zeit";
import { device, expectReadable, problem, setBroken, signIn } from "../support/konto";

/** Die früheren Tage. */
const days = (page: Page) => page.getByRole("list", { name: "Letzte Einträge" }).getByRole("listitem");
/** Was heute an Koffein dasteht, jedes Getränk für sich. */
const cups = (page: Page) => page.getByRole("list", { name: /^Koffein.*einzeln$/ }).getByRole("listitem");
const today = () => localDay(new Date(), "Europe/Berlin");
const yesterday = () => shiftDay(today(), -1);
const choice = (page: Page, group: string, name: string | RegExp) => page.getByRole("group", { name: group }).getByRole("button", { name });
const drinks = (page: Page) => page.getByRole("group", { name: "Koffein dazurechnen, ungefähre Werte" });
const drink = (page: Page, name: string) => drinks(page).getByRole("button", { name, exact: true }).click();
/** Alles ist beim Server angekommen. */
const saved = (page: Page) => expect(page.getByText("Gespeichert um")).toBeVisible();
const unsaved = (page: Page) => page.getByRole("status").getByText("Noch nicht gespeichert");
/** Der Server lässt sich mit den Antworten Zeit, bis der Test sie freigibt. */
async function holdAnswers(page: Page) {
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/tagebuch", async (route) => {
    if (route.request().method() === "POST") await waiting;
    await route.continue();
  });
  return () => answer();
}
/** Im Browser ist gestern um diese Uhrzeit. So lässt sich ein ganzer Tag durchspielen, ohne dass etwas in der Zukunft liegt. */
const yesterdayAt = (time: string) => toInstant(`${yesterday()}T${time}`, "Europe/Berlin")!;

async function openDiary(page: Page) {
  const email = await signIn(page);
  await page.goto("/tagebuch");
  await expect(page.getByRole("heading", { level: 1, name: "Einträge" })).toBeVisible();
  await expect(page.getByLabel("Notiz")).toBeEnabled(); // Vorher nimmt das Feld nichts an.
  return email;
}

async function writeNote(page: Page, text: string) {
  await page.getByLabel("Notiz").fill(text);
  await page.getByLabel("Notiz").blur();
  await saved(page);
}

async function addField(page: Page, name: string, type: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: type }).click();
  await page.getByRole("button", { name: "Feld anlegen" }).click();
  await expect(page.getByText(`„${name}“ ist angelegt.`)).toBeVisible();
}

test("Gläser zählen mit Plus und Minus, nie unter null", async ({ page }) => {
  await openDiary(page);
  const glasses = page.getByLabel("Alkohol in Gläsern");
  await page.getByRole("button", { name: "Ein Glas mehr" }).click();
  await page.getByRole("button", { name: "Ein Glas mehr" }).click();
  await expect(glasses).toHaveValue("2");
  for (let count = 0; count < 3; count++) await page.getByRole("button", { name: "Ein Glas weniger" }).click();
  await expect(glasses).toHaveValue("0");
  await saved(page);
  await page.reload();
  await expect(glasses).toHaveValue("0");
});

const sheet = (page: Page) => page.getByRole("main").locator("canvas");
const drawn = (page: Page) => expect(sheet(page)).toHaveAttribute("data-drawn", "");

/** Wie viele Bilder die Seite in einer halben Sekunde bestellt. */
const framesAsked = (page: Page) =>
  page.evaluate(async () => {
    const ask = window.requestAnimationFrame;
    let count = 0;
    window.requestAnimationFrame = (draw) => (count++, ask(draw));
    await new Promise((done) => setTimeout(done, 500));
    window.requestAnimationFrame = ask;
    return count;
  });

test("bei weniger Bewegung steht das Blatt sofort still, auch nach dem Speichern", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDiary(page);
  await drawn(page);
  const picture = async () => (await sheet(page).screenshot()).toString("base64");
  const blank = await picture();
  await choice(page, "Stimmung", "5, sehr gut").click();
  await expect.poll(async () => (await picture()) !== blank).toBe(true);
  await saved(page);
  await expect.poll(() => framesAsked(page)).toBe(0);
  expect(errors).toEqual([]);
});

test("auf langsamen Geräten zeichnet das Blatt nach wenigen Bildern gröber", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { frames: 0 });
    window.requestAnimationFrame = (draw) => window.setTimeout(() => {
      const canvas = document.querySelector("main canvas") as HTMLCanvasElement | null;
      if (canvas && canvas.width * canvas.height > 70_000) (window as unknown as { frames: number }).frames++;
      draw(performance.now());
    }, 200);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDiary(page);
  await expect.poll(() => sheet(page).evaluate((canvas: HTMLCanvasElement) => canvas.width * canvas.height)).toBeLessThan(70_000);
  expect(await page.evaluate(() => (window as unknown as { frames: number }).frames)).toBeLessThan(8);
});

test("nach der letzten Berührung kommt das Wasser zur Ruhe und braucht keinen Strom mehr", async ({ page }) => {
  await page.clock.install();
  await openDiary(page);
  await choice(page, "Stimmung", "4, gut").click();
  await drawn(page);
  expect(await framesAsked(page)).toBeGreaterThan(0);
  await page.clock.fastForward(20_000);
  await expect.poll(() => framesAsked(page)).toBe(0);
});

test("ein langsames Gerät zeichnet gröber", async ({ page }) => {
  await page.addInitScript(() => {
    window.requestAnimationFrame = (draw) => window.setTimeout(() => draw(performance.now()), 70);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  });
  await openDiary(page);
  await drawn(page);
  // Verglichen wird mit der vollen Größe: Bis der Test nachsieht, kann das Blatt schon gröber sein.
  await expect.poll(() => sheet(page).evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.offsetWidth)).toBeLessThan(1);
});

test("reicht auch die gröbste Stufe nicht, steht das Wasser still und bremst die Seite nicht mehr", async ({ page }) => {
  await page.addInitScript(() => {
    window.requestAnimationFrame = (draw) => window.setTimeout(() => draw(performance.now()), 70);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  });
  await openDiary(page);
  await drawn(page);
  // Von selbst käme es erst nach 13 Sekunden zur Ruhe.
  await expect.poll(() => framesAsked(page), { timeout: 7_000 }).toBe(0);
  // Eine Angabe ist trotzdem sofort zu sehen, danach ist wieder Ruhe.
  const picture = async () => (await sheet(page).screenshot()).toString("base64");
  const blank = await picture();
  await choice(page, "Stimmung", "5, sehr gut").click();
  await expect.poll(async () => (await picture()) !== blank).toBe(true);
  await expect.poll(() => framesAsked(page), { timeout: 2_000 }).toBe(0);
});

test("eine Pause im Hintergrund zählt nicht als langsames Bild", async ({ page }) => {
  await page.addInitScript(() => {
    // Gestellte Uhr: Jedes Bild dauert 16 ms, egal wie schnell der Rechner ist.
    const next = window.requestAnimationFrame.bind(window);
    const time = Object.assign(window, { clock: 0, frame: 16 });
    performance.now = () => time.clock;
    window.requestAnimationFrame = (draw) => next(() => draw((time.clock += time.frame)));
  });
  await openDiary(page);
  await drawn(page);
  const width = () => sheet(page).evaluate((canvas: HTMLCanvasElement) => canvas.width);
  const before = await width();
  await sheet(page).evaluate(async () => {
    const time = window as unknown as { clock: number; frame: number };
    const show = (state: string) => {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    show("hidden");
    time.clock += 5_000;
    show("visible");
    // Gleich nach der Rückkehr ruckelt es kurz.
    const from = time.clock;
    time.frame = 50;
    while (time.clock < from + 150) await new Promise((done) => setTimeout(done, 5));
    time.frame = 16;
  });
  expect(await width()).toBe(before);
});

test("nimmt das System die Grafik weg, zeichnet das Blatt danach weiter", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "nur Chromium kann den Verlust nachstellen");
  await openDiary(page);
  await drawn(page);
  await sheet(page).evaluate((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext("webgl")!.getExtension("WEBGL_lose_context")!;
    canvas.addEventListener("webglcontextlost", () => setTimeout(() => extension.restoreContext(), 700), { once: true });
    extension.loseContext();
  });
  await expect(sheet(page)).not.toHaveAttribute("data-drawn");
  await drawn(page);
});

test("ohne Grafikkarte liegt der Tropfen als Bild auf dem Blatt. Er bleibt beim Speichern liegen, und der Tag hat nur einen", async ({ page }) => {
  await page.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null));
  await openDiary(page);
  const drops = page.getByRole("main").locator("canvas + svg path");
  await expect(page.getByRole("main").locator("canvas + svg")).toHaveCount(1);
  await expect(drops).toHaveCount(0);
  await choice(page, "Stimmung", "5, sehr gut").click();
  await expect(drops).toHaveCount(1);
  const seen = await drops.first().evaluateHandle((path) => {
    const seen = { fewest: 1, most: 1 };
    const svg = path.closest("svg")!;
    new MutationObserver(() => {
      const count = svg.querySelectorAll("path").length;
      Object.assign(seen, { fewest: Math.min(seen.fewest, count), most: Math.max(seen.most, count) });
    }).observe(svg, { childList: true, subtree: true });
    return seen;
  });
  await saved(page);
  await choice(page, "Energie", "2, niedrig").click();
  await drink(page, "Kaffee +90");
  await saved(page);
  expect(await seen.jsonValue()).toEqual({ fewest: 1, most: 1 });
});

test("Marken rechnen ihr Koffein dazu, und jedes Getränk steht mit Namen da", async ({ page }) => {
  await openDiary(page);
  let sum = 0;
  for (const [name, amount] of [["LevlUp 8 g", 200], ["Monster 0,5 l", 160], ["Red Bull 0,25 l", 80], ["Kong Strong 0,33 l", 106], ["Kong Strong 0,5 l", 160], ["Effect 0,33 l", 106]] as const) {
    await drink(page, `${name} +${amount}`);
    sum += amount;
    await expect(page.getByRole("group", { name: "Koffein heute" }).getByText(`${sum} mg`, { exact: true }).first()).toBeVisible();
    await expect(cups(page).filter({ hasText: name })).toContainText(`${amount} mg`);
  }
});

test("morgens ein Kaffee, mittags ein Espresso: beide stehen ohne „Speichern“ im selben Tag", async ({ page }) => {
  await page.clock.install({ time: yesterdayAt("08:10") });
  await openDiary(page);
  await drink(page, "Kaffee +90");
  await saved(page);
  await page.clock.setSystemTime(yesterdayAt("12:30"));
  await page.reload();
  await expect(cups(page)).toHaveCount(1);
  await drink(page, "Espresso +80");
  await saved(page);
  await expect(page.getByRole("button", { name: /speichern/i })).toHaveCount(0);
  for (let round = 0; round < 2; round++) {
    await expect(page.getByRole("group", { name: "Koffein heute" }).getByText("170 mg", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Uhrzeit für Kaffee")).toHaveValue("08:10");
    await expect(page.getByLabel("Uhrzeit für Espresso")).toHaveValue("12:30");
    await page.reload();
  }
});

test("um Mitternacht beginnt in der offenen App ein leerer Tag, und der alte rückt in die Liste", async ({ page }) => {
  await page.clock.install({ time: yesterdayAt("23:58") });
  await openDiary(page);
  await choice(page, "Stimmung", "4, gut").click();
  await drink(page, "Kaffee +90");
  await saved(page);
  await expect(days(page)).toHaveCount(0);
  // Angefangen vor Mitternacht: Die Notiz gehört noch zum alten Tag.
  await page.getByLabel("Notiz").fill("später Abend");
  await page.clock.fastForward("03:00");
  await expect(page.getByRole("heading", { level: 2, name: /^Heute/ })).toBeVisible();
  await expect(cups(page)).toHaveCount(0);
  await expect(choice(page, "Stimmung", "4, gut")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByLabel("Notiz")).toHaveValue("");
  await expect(days(page)).toHaveCount(1);
  for (const text of ["Gestern", "Stimmung gut", "Koffein 90 mg", "später Abend"]) await expect(days(page)).toContainText(text);

  await choice(page, "Stimmung", "2, schlecht").click();
  await saved(page);
  await page.reload();
  await expect(choice(page, "Stimmung", "2, schlecht")).toHaveAttribute("aria-pressed", "true");
  await expect(days(page)).toHaveCount(1);
  await expect(days(page)).toContainText("Stimmung gut");
});

test("wer die Stimmung später anpasst, sieht „Geändert“ mit beiden Uhrzeiten. Wer sich nur vertippt, nicht", async ({ page }) => {
  await page.clock.install({ time: yesterdayAt("08:10") });
  await openDiary(page);
  const mood = page.getByRole("group", { name: "Stimmung" });
  await choice(page, "Stimmung", "5, sehr gut").click();
  await page.clock.setSystemTime(yesterdayAt("08:15"));
  await choice(page, "Stimmung", "4, gut").click();
  await saved(page);
  await expect(choice(page, "Stimmung", "4, gut")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Geändert")).toHaveCount(0);

  await page.clock.setSystemTime(yesterdayAt("18:05"));
  await choice(page, "Stimmung", "3, mittel").click();
  await expect(mood).toContainText(/Geändert 08:10 gut.*18:05 mittel/);
  await saved(page);
  await page.reload();
  await expect(mood).toContainText(/Geändert 08:10 gut.*18:05 mittel/);

  await page.clock.setSystemTime(new Date());
  await page.reload();
  await expect(days(page)).toContainText("Stimmung mittel (geändert, vorher gut)");

  // Abwählen nimmt den Verlauf mit.
  await days(page).getByRole("link", { name: "Gestern ändern" }).click();
  await expect(page).toHaveURL(`/tagebuch?tag=${yesterday()}`); // Sonst trifft der Klick noch die Seite von heute.
  await choice(page, "Stimmung", "3, mittel").click();
  await expect(page.getByText("Geändert")).toHaveCount(0);
  await expect(mood.locator("[aria-pressed=true]")).toHaveCount(0);
});

test("alles bleibt sichtbar, lässt sich einzeln ändern und einzeln wieder entfernen", async ({ page }, info) => {
  await openDiary(page);
  await expect(page.getByText("0 mg", { exact: true })).toHaveCount(0); // Nichts eingetragen ist etwas anderes als null.
  await expect(page.getByText("Noch kein früherer Tag.")).toBeVisible();
  await choice(page, "Stimmung", "4, gut").click();
  await choice(page, "Stress", "2, wenig").click();
  await drink(page, "Kaffee +90");
  await drink(page, "Espresso +80");
  await page.getByLabel("Alkohol in Gläsern").fill("0,5");
  await page.getByLabel("Notiz").fill("Zeile 1\nZeile 2");
  await page.getByLabel("Notiz").blur();
  await saved(page);
  // Uhrzeit, Name und „entfernen“ stehen in einer Zeile, und die Uhrzeit ist nicht abgeschnitten.
  const [clock, remove] = [page.getByLabel("Uhrzeit für Espresso"), page.getByRole("button", { name: /^Espresso um .* entfernen$/ })];
  const [left, right] = [(await clock.boundingBox())!, (await remove.boundingBox())!];
  expect(Math.abs(left.y + left.height / 2 - right.y - right.height / 2)).toBeLessThan(8);
  if (info.project.name === "pc") {
    const needed = await clock.evaluate((input) => {
      const copy = document.body.appendChild(input.cloneNode() as HTMLElement);
      copy.style.cssText = `font: ${getComputedStyle(input).font}; padding: ${getComputedStyle(input).padding}; border: 0; width: auto; position: absolute`;
      return [copy.offsetWidth, copy.remove()][0] as number;
    });
    expect(left.width).toBeGreaterThanOrEqual(needed - 1);
  }
  await page.reload();
  await expect(choice(page, "Stimmung", "4, gut")).toHaveAttribute("aria-pressed", "true");
  await expect(choice(page, "Stress", "2, wenig")).toHaveAttribute("aria-pressed", "true");
  await expect(cups(page)).toHaveCount(2);
  await expect(page.getByLabel("Alkohol in Gläsern")).toHaveValue("0,5");
  await expect(page.getByLabel("Notiz")).toHaveValue("Zeile 1\nZeile 2");

  await choice(page, "Stimmung", "4, gut").click(); // Zweiter Druck nimmt die Auswahl zurück.
  await choice(page, "Energie", "5, sehr hoch").click();
  await page.getByRole("button", { name: /^Kaffee um .* entfernen$/ }).click();
  await page.getByLabel("Uhrzeit für Espresso").fill("00:00");
  await page.getByLabel("Uhrzeit für Espresso").blur();
  await page.getByLabel("Alkohol in Gläsern").fill("");
  await page.getByLabel("Notiz").fill("");
  await page.getByLabel("Notiz").blur();
  await saved(page);
  await page.reload();
  await expect(page.getByRole("group", { name: "Stimmung" }).locator("[aria-pressed=true]")).toHaveCount(0);
  await expect(choice(page, "Energie", "5, sehr hoch")).toHaveAttribute("aria-pressed", "true");
  await expect(cups(page)).toHaveCount(1);
  await expect(page.getByLabel("Uhrzeit für Espresso")).toHaveValue("00:00");
  await expect(page.getByLabel("Alkohol in Gläsern")).toHaveValue("");
  await expect(page.getByLabel("Notiz")).toHaveValue("");
});

test("ein früherer Tag lässt sich ändern und nachtragen, ohne „Geändert“", async ({ page, request }) => {
  const email = await openDiary(page);
  await (await device(request, email)).entry(`${yesterday()}T07:00:00Z`, { mood: 4, caffeine_mg: 90, note: "alt" });
  await page.reload();
  await days(page).getByRole("link", { name: "Gestern ändern" }).click();
  await expect(page).toHaveURL(`/tagebuch?tag=${yesterday()}`);
  await expect(page.getByLabel("Notiz")).toHaveValue("alt");
  await choice(page, "Stimmung", "2, schlecht").click();
  await drink(page, "Cola +40");
  await page.getByLabel("Notiz").fill("neu");
  await page.getByLabel("Notiz").blur();
  await saved(page);
  await expect(page.getByText("Geändert")).toHaveCount(0);
  await expect(page.getByLabel("Uhrzeit für Cola")).toHaveValue("12:00");
  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  await expect(days(page)).toHaveCount(1);
  for (const text of ["Stimmung schlecht", "Koffein 130 mg", "neu"]) await expect(days(page)).toContainText(text);
  await expect(cups(page)).toHaveCount(0); // Heute bleibt leer.

  // Ein Tag, an dem noch nichts steht.
  await page.getByLabel("Anderen Tag öffnen").fill("2026-01-15");
  await page.getByRole("button", { name: "Öffnen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /15\. Januar/ })).toBeVisible();
  await choice(page, "Energie", "3, mittel").click();
  await saved(page);
  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  await expect(days(page)).toHaveCount(2);
  await expect(days(page).last()).toContainText("15. Januar");
});

test("alte Adressen einzelner Einträge führen zu ihrem Tag, unmögliche Tage zum heutigen", async ({ page, request }) => {
  const email = await openDiary(page);
  const id = crypto.randomUUID();
  await (await device(request, email)).entry("2026-01-14T23:30:00Z", { id, mood: 4 });
  const answer = await page.request.get(`/tagebuch/${id}`, { maxRedirects: 0 });
  expect([answer.status(), answer.headers().location]).toEqual([307, "/tagebuch?tag=2026-01-15"]);
  await page.goto(`/tagebuch/${id}`);
  await expect(choice(page, "Stimmung", "4, gut")).toHaveAttribute("aria-pressed", "true");
  for (const wrong of ["tag=quatsch", "tag=2026-02-30", "tag=9999-01-01", "tag=1999-12-31", "tag=2026-01-15&tag=2026-01-16", "vor=quatsch"]) {
    await page.goto(`/tagebuch?${wrong}`);
    await expect(page.getByRole("heading", { level: 2, name: /^Heute/ })).toBeVisible();
  }
});

test("leere und unmögliche Eingaben werden erklärt, nichts geht verloren", async ({ page }) => {
  await openDiary(page);
  await page.getByRole("button", { name: "Menge eintragen" }).click();
  await expect(cups(page)).toHaveCount(0);
  await page.getByLabel("Notiz").fill("bleibt stehen");
  await page.getByLabel("Andere Menge in mg").fill("9000");
  await page.getByRole("button", { name: "Menge eintragen" }).click();
  await expect(problem(page)).toContainText("von 0 bis 2.000");
  await expect(page.getByLabel("Andere Menge in mg")).toHaveValue("9000");
  await expect(page.getByLabel("Notiz")).toHaveValue("bleibt stehen");
  await expect(cups(page)).toHaveCount(0);
  await page.getByLabel("Andere Menge in mg").fill("150");
  await page.getByRole("button", { name: "Menge eintragen" }).click();
  await expect(problem(page)).toHaveCount(0);
  await expect(cups(page)).toHaveCount(1);
  await expect(page.getByLabel("Andere Menge in mg")).toHaveValue("");

  // Eine Uhrzeit, die noch kommt, oder gar keine.
  await page.getByLabel("Uhrzeit für Koffein").fill("");
  await page.getByLabel("Uhrzeit für Koffein").blur();
  await expect(problem(page)).toContainText("Uhrzeit vollständig");
});

test("geht die Antwort verloren, legt der nächste Versuch nichts doppelt an und übernimmt Änderungen", async ({ page }) => {
  await openDiary(page);
  let lost = 0;
  await page.route("**/tagebuch", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    lost++;
    await route.abort();
  });
  await drink(page, "Kaffee +90");
  await page.getByLabel("Notiz").fill("einmal");
  await page.getByLabel("Notiz").blur();
  await expect(unsaved(page)).toBeVisible();
  await expect.poll(() => lost, { timeout: 10_000 }).toBeGreaterThan(1);
  await page.getByLabel("Notiz").fill("einmal, ergänzt");
  await page.getByLabel("Notiz").blur();
  await page.unroute("**/tagebuch");
  await page.getByRole("button", { name: "Noch einmal versuchen" }).click();
  await saved(page);
  await expect(unsaved(page)).toHaveCount(0);
  await page.reload();
  await expect(cups(page)).toHaveCount(1);
  await expect(page.getByLabel("Notiz")).toHaveValue("einmal, ergänzt");
});

test("solange die Seite lädt, lässt sich nichts eintippen, das danach verloren ginge", async ({ page }) => {
  await openDiary(page);
  let load = () => {};
  const loaded = new Promise<void>((resolve) => (load = resolve));
  await page.route(/\.js(\?|$)/, async (route) => {
    await loaded;
    await route.continue();
  });
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByLabel("Notiz")).toBeDisabled();
  load();
  await expect(page.getByLabel("Notiz")).toBeEnabled();
});

test("ohne Internet und bei einer Störung bleiben die Eingaben stehen und kommen danach von selbst an", async ({ page, context, request }) => {
  const email = await openDiary(page);
  await context.setOffline(true);
  await page.getByLabel("Notiz").fill("Entwurf");
  await drink(page, "Kaffee +90");
  await expect(unsaved(page)).toBeVisible();
  await expect(page.getByRole("status").getByText("Keine Verbindung.")).toBeInViewport({ ratio: 1 });
  await choice(page, "Stimmung", "4, gut").click();
  // Es wartet nur im Arbeitsspeicher. Auf dem Gerät bleibt nichts liegen.
  const kept = await page.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, await indexedDB.databases(), await caches.keys(), document.cookie]));
  for (const word of ["Entwurf", "Kaffee", "caffeine", "mood"]) expect(kept).not.toContain(word);
  await context.setOffline(false);
  await saved(page);
  await expect(unsaved(page)).toHaveCount(0);

  await setBroken(request, email, true);
  await drink(page, "Espresso +80");
  await expect(unsaved(page)).toBeVisible();
  await expect(page.getByRole("status").getByText("Das hat nicht geklappt")).toBeVisible();
  await expect(cups(page)).toHaveCount(2);
  await setBroken(request, email, false);
  await page.getByRole("button", { name: "Noch einmal versuchen" }).click();
  await saved(page);
  await page.reload();
  await expect(cups(page)).toHaveCount(2);
  await expect(choice(page, "Stimmung", "4, gut")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Notiz")).toHaveValue("Entwurf");
});

test("die Notiz speichert kurz nach dem Tippen, auch wenn das Feld offen bleibt, und springt dabei nicht", async ({ page }) => {
  await openDiary(page);
  const note = page.getByLabel("Notiz");
  await note.focus();
  await page.keyboard.type("Guter Tag ");
  await saved(page);
  await expect(note).toHaveValue("Guter Tag ");
  await expect(note).toBeFocused();
  await page.keyboard.type("bisher");
  await expect(note).toHaveValue("Guter Tag bisher");
  // Wer die App wechselt, bevor die Pause um ist, verliert nichts.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(note).toHaveValue("Guter Tag bisher");
  await saved(page);
  await page.reload();
  await expect(note).toHaveValue("Guter Tag bisher");
});

test("was ein anderes Gerät eingetragen hat, steht nach dem Zurückkehren da", async ({ page, request }) => {
  const email = await openDiary(page);
  await expect(cups(page)).toHaveCount(0);
  await (await device(request, email)).entry(new Date(Date.now() - 1000).toISOString(), { caffeine_mg: 90 });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(cups(page)).toHaveCount(1);
});

test("der andere sieht keine Einträge und Felder und kann keine öffnen", async ({ page, browser, baseURL, request }) => {
  const email = await openDiary(page);
  await page.getByRole("link", { name: "Eigene Felder" }).click();
  await addField(page, "Sauna", "Ja oder Nein");
  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  await writeNote(page, "nur für mich");
  const id = crypto.randomUUID();
  await (await device(request, email)).entry("2026-01-15T07:00:00Z", { id, mood: 4, note: "nur für mich" });

  const other = await (await browser.newContext({ baseURL })).newPage();
  await openDiary(other);
  await expect(other.getByText("Noch kein früherer Tag.")).toBeVisible();
  await expect(other.getByLabel("Notiz")).toHaveValue("");
  await expect(other.getByRole("group", { name: "Sauna" })).toBeHidden();
  await other.goto("/tagebuch?tag=2026-01-15");
  await expect(other.getByLabel("Notiz")).toHaveValue("");
  await expect(other.getByRole("group", { name: "Stimmung" }).locator("[aria-pressed=true]")).toHaveCount(0);
  expect((await other.goto(`/tagebuch/${id}`))!.status()).toBe(404);
  await expect(other.getByText("nur für mich")).toBeHidden();
  await other.context().close();
});

test("ohne Anmeldung führt jede Seite und das Speichern zur Anmeldung", async ({ page, context }) => {
  await openDiary(page);
  await context.clearCookies();
  await drink(page, "Kaffee +90");
  await expect(page).toHaveURL("/anmelden");
  for (const path of ["/tagebuch", "/tagebuch?tag=2026-01-15", "/tagebuch?vor=2026-01-15", "/tagebuch/felder", "/tagebuch/00000000-0000-4000-8000-000000000000"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/anmelden");
  }
});

test("unbekannte Einträge ergeben 404", async ({ page }) => {
  await openDiary(page);
  for (const id of ["quatsch", "00000000-0000-4000-8000-000000000000"]) expect((await page.goto(`/tagebuch/${id}`))!.status()).toBe(404);
});

test("eigene Felder anlegen, benutzen und entfernen: Tage mit einem Wert behalten ihn", async ({ page }) => {
  await openDiary(page);
  await page.getByRole("link", { name: "Eigene Felder" }).click();
  await addField(page, "Sauna", "Ja oder Nein");
  await addField(page, "Bildschirmzeit", "Zahl");
  await page.getByLabel("Name").fill("sauna");
  await page.getByRole("button", { name: "Feld anlegen" }).click();
  await expect(problem(page)).toContainText("gibt es schon");

  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  await choice(page, "Sauna", "Nein").click();
  await page.getByLabel("Bildschirmzeit").fill("viel");
  await page.keyboard.press("Enter");
  await expect(problem(page)).toContainText("Bildschirmzeit: Gib");
  await page.getByLabel("Bildschirmzeit").fill("2,5");
  await page.keyboard.press("Enter");
  await saved(page);

  await page.getByRole("link", { name: "Eigene Felder" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Sauna entfernen" }).click();
  await expect(page.getByText("„Sauna“ ist entfernt.")).toBeFocused();
  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  // Heute steht schon etwas darin, deshalb bleibt es heute sichtbar. An einem leeren Tag fehlt es.
  await expect(choice(page, "Sauna", "Nein")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Bildschirmzeit")).toHaveValue("2,5");
  await page.goto("/tagebuch?tag=2026-01-15");
  await expect(page.getByLabel("Bildschirmzeit")).toHaveValue("");
  await expect(page.getByRole("group", { name: "Sauna" })).toHaveCount(0);
});

test("mehr als zehn eigene Felder gehen nicht", async ({ page }) => {
  await openDiary(page);
  await page.getByRole("link", { name: "Eigene Felder" }).click();
  for (let count = 1; count <= 10; count++) await addField(page, `Feld ${count}.`, "Zahl");
  await page.getByLabel("Name").fill("Feld 11");
  await page.getByRole("button", { name: "Feld anlegen" }).click();
  await expect(problem(page)).toContainText("Mehr als 10");
});

test.describe("auf Reisen", () => {
  test.use({ timezoneId: "America/New_York" });
  test("die Uhrzeit gilt am Ort des Eintrags und bleibt beim Ändern so", async ({ page, browser, baseURL }) => {
    const email = await openDiary(page);
    await page.goto("/tagebuch?tag=2026-01-14");
    await drink(page, "Kaffee +90");
    await page.getByLabel("Uhrzeit für Kaffee").fill("23:30");
    await page.getByLabel("Uhrzeit für Kaffee").blur();
    await writeNote(page, "New York");

    // In Berlin war da schon der 15. Januar.
    const home = await (await browser.newContext({ baseURL, timezoneId: "Europe/Berlin" })).newPage();
    await signIn(home, email);
    await home.goto("/tagebuch");
    await expect(days(home)).toContainText("Mittwoch, 14. Januar");
    await days(home).getByRole("link", { name: /ändern/ }).click();
    await expect(home.getByLabel("Uhrzeit für Kaffee")).toHaveValue("23:30");
    await writeNote(home, "New York, ergänzt");
    await home.getByLabel("Uhrzeit für Kaffee").fill("22:15");
    await home.getByLabel("Uhrzeit für Kaffee").blur();
    await saved(home);
    await home.reload();
    await expect(home.getByLabel("Uhrzeit für Kaffee")).toHaveValue("22:15");
    await expect(home.getByLabel("Notiz")).toHaveValue("New York, ergänzt");
    await home.context().close();
  });
});

test("während des Speicherns lässt sich weiter eintragen, und alles kommt an", async ({ page }) => {
  await openDiary(page);
  const answer = await holdAnswers(page);
  await choice(page, "Stimmung", "4, gut").click();
  await page.getByLabel("Notiz").focus();
  await page.keyboard.type("Erster Satz");
  await drink(page, "Kaffee +90");
  await drink(page, "Kaffee +90");
  await page.getByLabel("Notiz").focus();
  await page.keyboard.press("End");
  await page.keyboard.type(" und mehr");
  await expect(page.getByLabel("Notiz")).toHaveValue("Erster Satz und mehr");
  await expect(page.getByText("Gespeichert um")).toHaveCount(0);
  answer();
  await saved(page);
  await expect(page.getByLabel("Notiz")).toHaveValue("Erster Satz und mehr");
  await page.getByLabel("Notiz").blur();
  await saved(page);
  await page.reload();
  await expect(page.getByLabel("Notiz")).toHaveValue("Erster Satz und mehr");
  await expect(cups(page)).toHaveCount(2);
  await expect(choice(page, "Stimmung", "4, gut")).toHaveAttribute("aria-pressed", "true");
});

test("wer während des Speicherns die Seite verlässt, findet danach alles genau einmal", async ({ page }) => {
  await openDiary(page);
  const answer = await holdAnswers(page);
  await drink(page, "Kaffee +90");
  await page.getByLabel("Notiz").fill("Erster Eintrag"); // Noch nicht einmal übergeben.
  await page.getByRole("link", { name: "Eigene Felder" }).click();
  answer();
  await expect(page.getByRole("heading", { level: 1, name: "Eigene Felder" })).toBeVisible();
  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  await expect(cups(page)).toHaveCount(1);
  await expect(page.getByLabel("Notiz")).toHaveValue("Erster Eintrag");
  await saved(page);
  await page.reload();
  await expect(cups(page)).toHaveCount(1);
  await expect(page.getByLabel("Notiz")).toHaveValue("Erster Eintrag");
});

test("eine zu lange Notiz wird erklärt und nicht abgeschnitten", async ({ page }) => {
  await openDiary(page);
  await page.getByLabel("Notiz").fill("x".repeat(2001));
  await expect(problem(page)).toContainText("Die Notiz ist zu lang");
  await expect(page.getByLabel("Notiz")).toHaveValue("x".repeat(2001));
});

test("Ungespeichertes übersteht den Weg zu den eigenen Feldern, aber nicht den Wechsel des Kontos", async ({ page }) => {
  await openDiary(page);
  // Nur das Speichern im Tagebuch scheitert, alles andere geht.
  await page.route("**/tagebuch", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.getByLabel("Notiz").fill("Entwurf");
  await expect(unsaved(page)).toBeVisible();
  await page.getByRole("link", { name: "Eigene Felder" }).click();
  await addField(page, "Sauna", "Ja oder Nein");
  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  await expect(page.getByLabel("Notiz")).toHaveValue("Entwurf");
  await expect(page.getByRole("group", { name: "Sauna" })).toBeVisible();

  await page.getByRole("link", { name: "Zum Konto" }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL("/anmelden");
  // Ohne die Seite neu zu laden, denn das würde den Arbeitsspeicher ohnehin leeren.
  await page.getByLabel("E-Mail").fill(`anderes-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Passwort").fill("richtiges-passwort");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await page.getByRole("link", { name: "Zum Tagebuch" }).click();
  await expect(page.getByLabel("Notiz")).toBeEnabled();
  await expect(page.getByLabel("Notiz")).toHaveValue("");
  await expect(unsaved(page)).toHaveCount(0);
});

test("geht beim Anlegen eines Feldes die Antwort verloren, stimmt die Meldung trotzdem", async ({ page }) => {
  await openDiary(page);
  await page.getByRole("link", { name: "Eigene Felder" }).click();
  await page.route("**/tagebuch/felder", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByLabel("Name").fill("Sauna");
  await page.getByRole("button", { name: "Feld anlegen" }).click();
  await expect(problem(page)).toContainText("Keine Verbindung");
  await page.unroute("**/tagebuch/felder");
  await page.getByLabel("Name").fill("Kalte Dusche");
  await page.getByRole("button", { name: "Feld anlegen" }).click();
  await expect(problem(page)).toContainText("„Sauna“ wurde schon angelegt");
  await page.getByRole("button", { name: "Feld anlegen" }).click();
  await expect(page.getByText("„Kalte Dusche“ ist angelegt.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Eigene Felder" }).getByRole("listitem")).toHaveCount(2);
});

test("ältere Einträge stehen auf der nächsten Seite", async ({ page, request }) => {
  const email = await openDiary(page);
  // Direkt in die Datenbank: 20 Tage über die Seite dauern auf langsamen Rechnern über eine Minute.
  const other = await device(request, email);
  for (let count = 1; count <= 20; count++) await other.entry(`${shiftDay(today(), -count)}T11:00:00Z`, { note: `Tag Nummer ${count}.` });
  await page.reload();
  await expect(days(page)).toHaveCount(15);
  await expect(days(page).first()).toContainText("Nummer 1.");
  const older = page.getByRole("link", { name: "Ältere Einträge" });
  await older.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Frühere Einträge" })).toBeVisible();
  await expect(days(page)).toHaveCount(5);
  await expect(days(page).first()).toContainText("Nummer 16.");
  await expect(days(page).last()).toContainText("Nummer 20.");
  await expect(older).toHaveCount(0);
  await page.getByRole("link", { name: "Zurück zu Tagebuch" }).click();
  await expect(days(page)).toHaveCount(15);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`Tagebuch ist gut lesbar, passt auf schmale Handys und geht mit der Tastatur: ${colorScheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 568 });
    const email = await openDiary(page);
    const other = await device(request, email);
    await other.entry(`${yesterday()}T07:00:00Z`, { mood: 4, energy: 2, stress: 3, caffeine_mg: 90, note: "Ein ganzer Satz." });
    await other.entry(`${yesterday()}T17:00:00Z`, { mood: 2, breathing_minutes: 3 });
    await page.reload();
    await expect(choice(page, "Stimmung", "1, sehr schlecht")).toBeEnabled();
    await choice(page, "Stimmung", "1, sehr schlecht").focus();
    await page.keyboard.press("Enter");
    await expect(choice(page, "Stimmung", "1, sehr schlecht")).toBeFocused();
    await saved(page);
    await expect(choice(page, "Stimmung", "1, sehr schlecht")).toBeFocused();
    const coffee = drinks(page).getByRole("button", { name: "Kaffee +90" });
    await coffee.focus();
    await page.keyboard.press("Enter");
    await expect(cups(page)).toHaveCount(1);
    await expect(coffee).toBeFocused();
    // Mit der Zeile verschwindet ihr Knopf. Die Tastatur steht danach auf der Karte, nicht wieder am Anfang der Seite.
    await cups(page).getByRole("button", { name: /entfernen/ }).focus();
    await page.keyboard.press("Enter");
    await expect(cups(page)).toHaveCount(0);
    await expect(page.locator(":focus")).toContainText("Koffein heute");
    await drink(page, "Kong Strong 0,33 l +106");
    for (const target of [days(page).getByRole("link"), ...await cups(page).locator("input, button").all(), ...await page.getByRole("group", { name: "Stimmung" }).getByRole("button").all(), page.getByRole("button", { name: "Menge eintragen" }), page.getByRole("button", { name: "Öffnen" })]) {
      const { width, height } = (await target.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
    await expectReadable(page, 30);
    await page.goto(`/tagebuch?tag=${yesterday()}`);
    await expect(page.getByText("Geändert")).toBeVisible();
    await expectReadable(page, 25);
    await page.goto("/tagebuch/felder");
    await addField(page, "Bildschirmzeit-in-Stunden-pro-Tag-gesamt", "Zahl");
    await expectReadable(page, 10);
  });
}
