import { randomUUID } from "node:crypto";
import { type APIRequestContext, type Locator, type Page, expect, test } from "@playwright/test";
import { writer } from "../support/ernaehrung";
import { expectReadable, problem, signIn } from "../support/konto";

// Fotos zu Rezepten. Alle Rezepte und Bilder sind erfunden, jedes Konto ist neu und leer.
const PATH = "/eintragen/ernaehrung";
const LIST = `${PATH}/rezepte`;
const picker = (page: Page) => page.locator("input[type=file]");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const photos = (page: Page | Locator) => page.locator(`img[src^="${PATH}/fotos/"]`);
const card = (page: Page, name: string) => page.getByRole("region", { name: "Rezepte" }).getByRole("button", { name: new RegExp(`^${name}`) });
type Photo = { recipe_id: string; id: string; content: string };
const stored = async (page: Page) => (await (await page.request.get("/konto/export")).json()).daten.recipe_photos as Photo[];
/** Ob das Bild wirklich gemalt wurde. Die Breite ist 0, solange es fehlt. */
const painted = (page: Page) => photos(page).evaluateAll((list) => list.map((image) => (image as HTMLImageElement).naturalWidth));

/** Neues Konto mit Rezepten, die an der App vorbei entstehen. Gibt ihre Kennungen zurück. */
async function open(page: Page, request: APIRequestContext, names = ["Porridge"]) {
  const { post } = await writer(request, await signIn(page));
  const ids: string[] = [];
  for (const name of names) {
    const id = randomUUID();
    await post("recipes", { id, name, portions: 2 });
    await post("recipe_items", { recipe_id: id, id: randomUUID(), position: 0, name: "Haferflocken", amount: 80, kcal: 370, protein: 13.5, fat: 7, carbohydrates: 58 });
    ids.push(id);
  }
  return ids as [string, ...string[]];
}

async function edit(page: Page, id: string) {
  await page.goto(`${PATH}/rezept/${id}`);
  await expect(page.getByRole("button", { name: /^Foto (wählen|ersetzen)$/ })).toBeVisible();
}

/** Ein Bild im Querformat, links rot, in der Mitte grün, rechts blau, mit einem erfundenen Aufnahmeort in den Angaben. */
async function photo(page: Page, type = "image/jpeg", [width, height] = [1800, 900]) {
  const base64 = await page.evaluate(([kind, width, height]) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [width, height];
    const context = canvas.getContext("2d")!;
    for (const [index, color] of ["#ff0000", "#00ff00", "#0000ff"].entries()) {
      context.fillStyle = color;
      context.fillRect((index * width) / 3, 0, width / 3, height);
    }
    return canvas.toDataURL(kind, 0.9).split(",")[1]!;
  }, [type, width!, height!] as const);
  const bytes = Buffer.from(base64, "base64");
  if (type !== "image/jpeg") return { name: "bild.png", mimeType: type, buffer: bytes };
  const place = Buffer.from("Exif\0\0Aufnahmeort: erfunden");
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, 0, place.length + 2]), place]);
  return { name: "bild.jpg", mimeType: type, buffer: Buffer.concat([bytes.subarray(0, 2), segment, bytes.subarray(2)]) };
}

/** Größe und Farbe links, in der Mitte und rechts, so wie der Browser das Bild zeigt. */
const look = (page: Page, path: string) => page.evaluate(async (address) => {
  const image = await createImageBitmap(await (await fetch(address)).blob());
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [image.width, image.height];
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0);
  const color = (part: number) => [...context.getImageData(Math.floor(image.width * part), Math.floor(image.height / 2), 1, 1).data].slice(0, 3).map((value) => (value > 128 ? 1 : 0)).join("");
  return { size: [image.width, image.height], colors: [color(0.1), color(0.5), color(0.9)] };
}, path);

async function choose(page: Page, file: Awaited<ReturnType<typeof photo>>) {
  await picker(page).setInputFiles(file);
  await expect(page.getByText("Das Foto ist gespeichert.")).toBeVisible();
}

test("Foto wählen: verkleinert, ohne Aufnahmeort, auf der Karte und im Blatt, danach ersetzen und entfernen", async ({ page, request }) => {
  const [id] = await open(page, request);
  await edit(page, id);
  await expect(photos(page)).toHaveCount(0);
  // Halb Getipptes im Formular darunter bleibt stehen, denn das Foto speichert für sich.
  await page.getByLabel("Name", { exact: true }).fill("Porridge mit Beeren");
  const file = await photo(page);
  expect(file.buffer.includes("Aufnahmeort")).toBe(true);
  await choose(page, file);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Porridge mit Beeren");
  const [first] = await stored(page);
  const path = `${PATH}/fotos/${first!.id}`;
  await expect(page.locator(`img[src="${path}"]`)).toBeVisible();
  expect(await look(page, path)).toEqual({ size: [960, 480], colors: ["100", "010", "001"] });

  const answer = await page.request.get(path);
  expect(answer.headers()).toMatchObject({ "content-type": "image/jpeg", "x-content-type-options": "nosniff" });
  expect(answer.headers()["cache-control"]).toContain("no-store");
  const served = await answer.body();
  expect(served.includes("Exif")).toBe(false);
  expect(served.toString("base64")).toBe(first!.content); // Der Download enthält es lesbar.

  await page.goto(LIST);
  await expect.poll(() => painted(page)).toEqual([960]);
  await card(page, "Porridge").click();
  const sheet = page.getByRole("dialog", { name: "Porridge" });
  await expect(photos(sheet)).toBeVisible();
  await sheet.getByRole("link", { name: "Rezept ändern" }).click();
  await expect(button(page, "Foto ersetzen")).toBeVisible();

  await choose(page, await photo(page, "image/png", [300, 600]));
  const [second, ...more] = await stored(page);
  expect(more).toEqual([]);
  expect(second!.id).not.toBe(first!.id);
  expect((await page.request.get(path)).status()).toBe(404);
  expect((await look(page, `${PATH}/fotos/${second!.id}`)).size).toEqual([300, 600]); // Kleines wird nicht vergrößert.
  // Auch über „Zurück“ steht dort das neue Foto und kein leerer Platz.
  await page.goBack();
  await expect(page.locator(`img[src="${PATH}/fotos/${second!.id}"]`).first()).toBeVisible();

  await edit(page, id);
  await button(page, "Foto entfernen").click();
  await expect(page.getByText("Das Foto ist entfernt.")).toBeVisible();
  await expect(button(page, "Foto wählen")).toBeFocused();
  await expect(photos(page)).toHaveCount(0);
  expect(await stored(page)).toEqual([]);
});

test("ein Fremder und ein Abgemeldeter bekommen weder das Foto noch das Rezept", async ({ page, browser, baseURL, request }) => {
  const [id] = await open(page, request);
  await edit(page, id);
  await choose(page, await photo(page));
  const path = `${PATH}/fotos/${(await stored(page))[0]!.id}`;
  expect((await page.request.get(path)).status()).toBe(200);
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signIn(other);
  const [strange, missing] = [await other.request.get(path), await other.request.get(`${PATH}/fotos/${randomUUID()}`)];
  expect([strange.status(), missing.status()]).toEqual([404, 404]);
  expect(await strange.text()).toBe(await missing.text());
  expect(await stored(other)).toEqual([]);
  expect((await other.request.get(`${PATH}/rezept/${id}`)).status()).toBe(404);
  await other.context().close();
  const answer = await request.get(path, { maxRedirects: 0 });
  expect(answer.status()).toBe(307);
  expect(answer.headers().location).toBe("/anmelden");
});

test("ist auf der offenen Seite inzwischen ein anderes Konto angemeldet, landet dort kein Foto", async ({ page, request }) => {
  const [id] = await open(page, request);
  await edit(page, id);
  const file = await photo(page);
  const second = await page.context().newPage();
  await page.context().clearCookies();
  await signIn(second);
  await picker(page).setInputFiles(file);
  await expect(problem(page)).toHaveText("Das Rezept gibt es nicht mehr.");
  expect(await stored(second)).toEqual([]);
});

test("was kein Bild ist, wird erklärt, und dieselbe Datei lässt sich noch einmal wählen", async ({ page, request }) => {
  const [id] = await open(page, request);
  await edit(page, id);
  for (let turn = 0; turn < 2; turn++) {
    await picker(page).setInputFiles({ name: "bild.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<script>alert(1)</script>") });
    await expect(problem(page)).toHaveText("Dieses Foto lässt sich nicht öffnen. Nimm ein anderes.");
  }
  expect(await stored(page)).toEqual([]);
});

test("der Server lehnt ab, was nicht aus der App kommt: zu groß oder mit Aufnahmeort", async ({ page, request }) => {
  const [id] = await open(page, request);
  await edit(page, id);
  const file = await photo(page);
  // Ohne Verkleinern im Browser: Das gezeichnete Bild wird durch ein anderes ersetzt, der Rest der App bleibt echt.
  for (const bytes of [file.buffer, Buffer.concat([file.buffer, Buffer.alloc(950_000, 1)])]) {
    await page.evaluate((base64) => {
      const set = FormData.prototype.set;
      FormData.prototype.set = function (this: FormData, name: string, value: string | Blob) {
        const sent = name === "photo" ? new Blob([Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0))], { type: "image/jpeg" }) : value;
        return set.call(this, name, sent as Blob);
      } as typeof set;
    }, bytes.toString("base64"));
    await picker(page).setInputFiles(file);
    await expect(problem(page)).toHaveText("Dieses Foto lässt sich nicht verwenden. Nimm ein anderes.");
    await page.reload();
    await expect(button(page, "Foto wählen")).toBeVisible();
  }
  expect(await stored(page)).toEqual([]);
});

test("ohne Internet und bei verlorener Antwort bleibt nichts unklar", async ({ page, context, request }) => {
  const [id] = await open(page, request);
  await edit(page, id);
  const file = await photo(page);
  await context.setOffline(true);
  await picker(page).setInputFiles(file);
  await expect(problem(page)).toContainText("Keine Verbindung.");
  await context.setOffline(false);
  expect(await stored(page)).toEqual([]);

  // Der Server speichert noch, aber die App erfährt es nicht. WebKit reicht Dateien in route.fetch() nicht weiter, deshalb speichert ein zweiter Tab.
  const second = await context.newPage();
  await edit(second, id);
  let lost = 0;
  await page.route(`**${PATH}/rezept/${id}`, async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost++;
    await choose(second, file);
    await route.abort();
  });
  await picker(page).setInputFiles(file);
  await expect(button(page, "Foto ersetzen")).toBeVisible();
  await expect(problem(page)).toContainText("sieh nach, ob es trotzdem gespeichert ist");
  // Noch einmal gewählt bleibt es bei einem Foto.
  await choose(page, file);
  expect(await stored(page)).toHaveLength(1);
});

test("lädt ein Foto nicht, steht der gezeichnete Teller da", async ({ page, request }) => {
  const [id] = await open(page, request);
  await edit(page, id);
  await choose(page, await photo(page));
  await page.route(`**${PATH}/fotos/**`, (route) => route.abort());
  await page.goto(LIST);
  await expect(card(page, "Porridge").locator("svg").first()).toBeVisible();
  await expect(photos(page)).toHaveCount(0);
});

test("viele Rezepte: Jede Karte zeigt ihr eigenes Foto oder den Teller, auch weiter rechts", async ({ page, request }) => {
  const names = ["Auflauf", "Bowl", "Curry", "Dal", "Eintopf", "Frittata"];
  const ids = await open(page, request, names);
  for (const id of [ids[0], ids[5]!]) {
    await edit(page, id);
    await choose(page, await photo(page));
  }
  await page.goto(LIST);
  const saved = await stored(page);
  for (const [index, name] of names.entries()) {
    await card(page, name).scrollIntoViewIfNeeded();
    const own = saved.find((entry) => entry.recipe_id === ids[index]);
    const image = card(page, name).locator("img");
    if (!own) await expect(image).toHaveCount(0);
    else {
      await expect(image).toHaveAttribute("src", `${PATH}/fotos/${own.id}`);
      await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(960);
    }
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`gut lesbar und groß genug zum Tippen: ${colorScheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme });
    const [id] = await open(page, request);
    await edit(page, id);
    await choose(page, await photo(page));
    for (const name of ["Foto ersetzen", "Foto entfernen"]) {
      const { width, height } = (await button(page, name).boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await expectReadable(page, 10);
  });
}
