import { describe, expect, it } from "vitest";
import { countIn, countWords, measuresFor, parseCount, toPack, weightOf } from "../../ernaehrung/einheiten";
import rows from "../../ernaehrung/grundlebensmittel.json";
import { toBrandHits } from "../../ernaehrung/suchen";

const foods = (Array.isArray(rows) ? rows : Object.values(rows).find(Array.isArray)) as unknown as [string, string][];
const units = (name: string, more: Partial<Parameters<typeof measuresFor>[0]> = {}) => measuresFor({ name, unit: "g", ...more }).measures.map(({ one, amount }) => `${one} ${amount}`);

describe("measuresFor", () => {
  it("hat für jedes der über 7000 Grundlebensmittel eine brauchbare Einheit", () => {
    expect(foods.length).toBeGreaterThan(7000);
    const bad = foods.filter(([code, name]) => {
      const { measures } = measuresFor({ name, unit: "g", code });
      return !measures.length || measures.length > 6 || new Set(measures.map(({ key }) => key)).size !== measures.length || measures.some(({ one, many, amount }) => !one || !many || !(amount > 0 && amount <= 5000));
    });
    expect(bad).toEqual([]);
  });

  it.each(["", "???", "Zorblax 3000", "Produkt ohne Namen", "寿司"])("hat auch für „%s“ eine", (name) => {
    expect(units(name)).toContain("Portion 100");
    expect(units(name, { unit: "ml" })[0]).toBe("Glas 200");
    expect(measuresFor({ name, unit: "g" }).sure).toBe(false);
  });

  it.each([
    ["Gouda", "Scheibe 25"], ["Gouda in Scheiben", "Scheibe 25"], ["Chicken Nuggets", "Nugget 20"], ["Monster Energy Ultra White", "Dose 500"], ["Red Bull Energy Drink", "Dose 250"],
    ["Apfel roh", "Stück 150"], ["Apfelsaft", "Glas 200"], ["Hühnerei roh", "Ei 55"], ["Toastbrot", "Scheibe 25"], ["Vollmilchschokolade", "Stück 5"], ["Milka Alpenmilch", "Stück 5"], ["Vollmilch frisch, 3,5 % Fett", "Glas 200"],
    ["Haferflocken", "Schale 50"], ["Banane roh", "Stück 120"], ["Trinkwasser", "Glas 250"], ["Milchreis", "Becher 150"], ["Salami", "Scheibe 15"], ["Leberwurst", "Portion 30"], ["Bockwurst gargezogen", "Stück 70"], ["Currywurst mit Pommes frites", "Stück 120"],
    ["Rotwein trocken", "Glas 200"], ["Schweinefilet", "Stück 150"], ["Kaffee (Getränk) mit Milch", "Tasse 150"], ["Olivenöl", "Esslöffel 10"], ["Pizza Margherita", "Stück 120"], ["Hafermilch", "Glas 200"], ["Kondensmilch mind. 7,5 % Fett", "Esslöffel 15"],
    ["Basmatireis gekocht", "Portion 180"], ["Eis Vanille", "Kugel 50"], ["Proteinriegel Cookies", "Riegel 40"], ["Red Bull Summer Edition Waldmeister-Eis", "Dose 250"], ["LevlUp Gaming Booster", "Portion 8"], ["Kinder Riegel", "Riegel 21"], ["Kesselchips Meersalz", "Handvoll 25"], ["Pizza Pilze", "Stück 120"], ["Whey Protein Schokolade", "Portion 30"], ["Hohes C Orange", "Glas 200"], ["Spaghetti", "Portion 100"], ["Spaghetti gekocht", "Teller 250"], ["Kirschtomaten", "Stück 15"],
  ])("beginnt bei „%s“ mit %s", (name, first) => expect(units(name)[0]).toBe(first));

  it("lässt sich von der Zubereitung nicht täuschen", () => {
    expect(units("Rind Lunge, gebraten ohne Fett (Pfanne)", { code: "U1" })[0]).toBe("Portion 125");
  });

  it("nimmt, was auf der Packung steht, und nennt es genau", () => {
    const can = measuresFor({ name: "Monster Energy", unit: "ml", pack: { total: 473, drink: true } });
    expect(can.measures[0]).toMatchObject({ one: "Dose", amount: 473, exact: true });
    expect(can.measures.map(({ one }) => one)).toContain("Glas");
    const slices = measuresFor({ name: "Gouda", unit: "g", pack: { total: 500, piece: 20 } }).measures;
    expect(slices[0]).toMatchObject({ one: "Scheibe", amount: 20, exact: true });
    expect(slices).toContainEqual(expect.objectContaining({ one: "Packung", amount: 500 }));
    expect(measuresFor({ name: "Chicken Nuggets", unit: "g", pack: { total: 500, serving: 125 } }).measures.slice(0, 2)).toMatchObject([{ one: "Nugget", exact: false }, { one: "Portion", amount: 125, exact: true }]);
  });

  it("nimmt die Größe des einzelnen Riegels, Bechers oder der Scheibe von der Packung", () => {
    expect(units("Snickers", { pack: { total: 250, serving: 50 } })[0]).toBe("Riegel 50");
    expect(units("Snickers", { pack: { total: 51 } })).toEqual(["Riegel 51"]);
    expect(units("Toast", { pack: { total: 375, serving: 37.5 } })[0]).toBe("Scheibe 37.5");
    expect(units("Skyr", { pack: { total: 500, serving: 100 } })[0]).toBe("Becher 150");
    expect(units("Skyr natur", { pack: { total: 500 } })).toEqual(["Becher 150", "Esslöffel 30", "Schale 250", "Packung 500"]);
  });

  it("unterscheidet trockenen und gekochten Reis an den Kalorien", () => {
    expect(units("Basmatireis", { kcal: 350 })[0]).toBe("Portion 75");
    expect(units("Basmatireis", { kcal: 130 })[0]).toBe("Portion 180");
  });

  it("nennt bei Getränken Gefäße, auch wenn der Name eine Frucht ist", () => {
    expect(units("Orange", { unit: "ml", pack: { total: 1500, drink: true } })[0]).toBe("Flasche 1500");
    expect(units("Capri-Sun Cherry", { unit: "ml", pack: { total: 2000, piece: 200, drink: true } })).toEqual(["Packung 200", "Glas 200", "Schluck 30"]);
  });

  it("macht aus einer großen Flasche keine Dose und aus einem Doppelpack keine Scheiben", () => {
    expect(units("Cola", { unit: "ml", pack: { total: 1500, drink: true } })).toContain("Flasche 1500");
    expect(units("Gouda", { pack: { total: 400, piece: 200 } })[0]).not.toBe("Scheibe 200");
  });
});

describe("toPack", () => {
  it.each([
    [{ quantity: "500g, 25x20g", product_quantity: 500 }, { total: 500, piece: 20 }],
    [{ quantity: "6 x 330 ml", product_quantity: "1980" }, { total: 1980, piece: 330, drink: true }],
    [{ quantity: "0,5 l" }, { total: 500, drink: true }],
    [{ quantity: "10 Stück, 530 g" }, { total: 530, piece: 53 }],
    [{ quantity: "250 g", product_quantity: 250, serving_quantity: 250 }, { total: 250 }],
    [{ quantity: "500 g", product_quantity: 500, serving_quantity: 125 }, { total: 500, serving: 125 }],
  ])("liest %o", (product, pack) => expect(toPack(product)).toEqual(pack));

  it.each([undefined, null, "x", [], {}, { quantity: 5 }, { quantity: "viel" }, { product_quantity: -4 }, { product_quantity: 1e9 }, { product_quantity: "NaN", serving_quantity: {} }, { serving_quantity: 0 }])("lässt Unbrauchbares weg: %o", (product) => {
    expect(toPack(product)).toBeUndefined();
  });

  it("kommt mit den Treffern der Suche mit", () => {
    expect(toBrandHits({ hits: [{ code: "2001234567893", product_name: "Gouda", quantity: "500g, 25x20g", product_quantity: 500, nutriments: {} }] })?.[0]?.pack).toEqual({ total: 500, piece: 20 });
  });
});

describe("Anzahl", () => {
  const slice = measuresFor({ name: "Gouda", unit: "g" }).measures[0]!;
  it("rechnet in Gramm", () => {
    expect(weightOf(2, slice)).toBe(50);
    expect(weightOf(0.5, slice)).toBe(12.5);
    expect(weightOf(1.1, { ...slice, amount: 0.3 })).toBe(0.3);
  });
  it("liest Getipptes", () => {
    expect([parseCount("2"), parseCount("1,5"), parseCount("0"), parseCount(""), parseCount("-1"), parseCount("zwei")]).toEqual([2, 1.5, null, null, null, null]);
  });
  it("erkennt ganze und halbe", () => {
    expect([countIn(75, slice), countIn(37.5, slice), countIn(80, slice), countIn(5000, slice)]).toEqual([3, 1.5, null, null]);
  });
  it("nennt Einzahl und Mehrzahl", () => {
    expect([0.5, 1, 1.5, 3].map((count) => countWords(count, slice))).toEqual(["½ Scheibe", "1 Scheibe", "1,5 Scheiben", "3 Scheiben"]);
  });
});
