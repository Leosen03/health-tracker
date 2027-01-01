import { expect, test } from "vitest";
import { allBlocks, arrange, moveBlock, parseHome, readHome, storedHome, toggleBlock, usualHome, withRest } from "./startseite";

test("ohne Auswahl gilt die übliche Seite, eine leere Auswahl bleibt leer", () => {
  for (const nothing of [null, undefined, "training", {}, 5]) expect(readHome(nothing)).toEqual(usualHome);
  expect(readHome([])).toEqual([]);
});

test("Unbekanntes und Doppeltes fällt beim Lesen weg, die Reihenfolge bleibt", () => {
  expect(readHome(["food", "gibt-es-nicht", "training", "food", 5, null, "toString", "__proto__", "ohne-kugel"])).toEqual(["food", "training"]);
});

test("die Kugel steht auch bei älteren Auswahlen oben, bis jemand sie abschaltet", () => {
  expect(readHome(["food", "week"])).toEqual(["orb", "food", "week"]);
  expect(readHome(["food", "orb"])).toEqual(["food", "orb"]);
  expect(readHome(storedHome(["food", "week"]))).toEqual(["food", "week"]);
  expect(readHome(storedHome([]))).toEqual([]);
  expect(storedHome(["food", "orb"])).toEqual(["food", "orb"]);
  expect(storedHome(null)).toBeNull();
});

test("gespeichert wird nur, was es gibt", () => {
  expect(parseHome(null)).toBeNull();
  expect(parseHome([])).toEqual([]);
  expect(parseHome(allBlocks)).toEqual(allBlocks);
  for (const wrong of [undefined, "food", {}, ["food", "food"], ["x"], [["food"]], [...allBlocks, "food"], ["constructor"]]) expect(parseHome(wrong), JSON.stringify(wrong)).toBeUndefined();
});

test("an, aus und verschieben", () => {
  const order = withRest(["food", "week", "report"]);
  expect(order.slice(0, 3)).toEqual(["food", "week", "report"]);
  expect([...order].sort()).toEqual([...allBlocks].sort());
  const without = toggleBlock(order, ["food", "week", "report"], "week");
  expect(without).toEqual(["food", "report"]);
  expect(toggleBlock(order, without, "week")).toEqual(["food", "week", "report"]);
  expect(arrange(order, ["report", "food"]).slice(0, 3)).toEqual(["report", "week", "food"]);
  expect(moveBlock(["food", "training", "week"], "week", -1)).toEqual(["food", "week", "training"]);
  expect(moveBlock(["food", "training"], "food", 1)).toEqual(["training", "food"]);
  // Am Rand und bei Fehlendem passiert nichts.
  expect(moveBlock(["food", "training"], "food", -1)).toEqual(["food", "training"]);
  expect(moveBlock(["food", "training"], "training", 1)).toEqual(["food", "training"]);
  expect(moveBlock(["food"], "week", 1)).toEqual(["food"]);
});

test("alle Bausteine passen zusammen in die Tabelle", () => {
  expect(allBlocks.length).toBeLessThanOrEqual(20);
  expect(JSON.stringify(storedHome(allBlocks.filter((one) => one !== "orb")), null, 1).length).toBeLessThanOrEqual(500);
});
