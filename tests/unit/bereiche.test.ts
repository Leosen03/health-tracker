import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { areaHref, areas, findModule, moduleHref, placeOf, stageName, tabAt } from "../../ui/bereiche";
import { contrast } from "../support/contrast";

const tabs = areas.flatMap((area) => area.tabs.map((tab) => ({ area, tab })));
const modules = tabs.flatMap(({ tab }) => tab.modules.map((module) => ({ tab, module })));
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

describe("Bereiche und Module", () => {
  it("kennt die fünf Bereiche und ihre Tabs in fester Reihenfolge", () => {
    expect(areas.map((area) => [area.name, areaHref(area), area.tabs.map(({ name }) => name)])).toEqual([
      ["Heute", "/", ["Übersicht", "Trends"]],
      ["Einträge", "/tagebuch", ["Tagebuch", "Gewohnheiten", "Atemübung"]],
      ["Ernährung", "/eintragen/ernaehrung", ["Kalorientracker", "Rezepte"]],
      ["Training", "/eintragen/training", ["Übersicht", "Läufe", "Übungen"]],
      ["Wir", "/wir", ["Wir"]],
    ]);
  });

  it("gibt jedem Tab und jedem Modul eine eigene Adresse", () => {
    const addresses = [...tabs.map(({ tab }) => tab.href), ...modules.map(({ tab, module }) => moduleHref(tab, module))];
    expect(new Set(addresses).size).toBe(addresses.length);
    for (const address of addresses) expect(address).toMatch(/^\/([a-z-]+(\/[a-z-]+)*)?$/);
  });

  it("jeder Tab hat eine Seite", () => {
    const pages = readdirSync("app", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("page.tsx"))
      .map((file) => "/" + file.replaceAll("\\", "/").split("/").slice(0, -1).filter((part) => !part.startsWith("(")).join("/"));
    for (const { tab } of tabs) expect(pages).toContain(tab.href);
  });

  // Alle Adressen, die es vor dem Umbau gab, bis auf /eintragen selbst. Links darauf gehen weiter.
  it.each([
    ["/", "Heute", "Übersicht"], ["/morgen", "Heute", "Übersicht"], ["/abend", "Heute", "Übersicht"],
    ["/trends", "Heute", "Trends"], ["/trends/schlaf", "Heute", "Trends"], ["/trends/gewicht", "Heute", "Trends"],
    ["/tagebuch", "Einträge", "Tagebuch"], ["/tagebuch/felder", "Einträge", "Tagebuch"],
    ["/eintragen/gewohnheiten", "Einträge", "Gewohnheiten"], ["/eintragen/atemuebung", "Einträge", "Atemübung"],
    ["/eintragen/ernaehrung", "Ernährung", "Kalorientracker"], ["/eintragen/ernaehrung/ziele", "Ernährung", "Kalorientracker"],
    ["/eintragen/ernaehrung/rezepte", "Ernährung", "Rezepte"], ["/eintragen/ernaehrung/rezept", "Ernährung", "Kalorientracker"],
    ["/eintragen/training", "Training", "Übersicht"], ["/eintragen/training/start", "Training", "Übersicht"], ["/eintragen/training/workout", "Training", "Übersicht"],
    ["/eintragen/training/laeufe", "Training", "Läufe"], ["/eintragen/training/uebungen", "Training", "Übungen"], ["/eintragen/training/uebungen/plank", "Training", "Übungen"],
    ["/wir", "Wir", "Wir"], ["/wir/freunde", "Wir", "Wir"],
  ])("%s gehört zu %s, %s", (path, area, tab) => {
    const place = placeOf(path);
    expect([place?.area.name, place?.tab.name]).toEqual([area, tab]);
  });

  it.each(["/konto", "/konto/loeschen", "/anpassen", "/trendsetter", "/eintragen", "/labor"])("%s gehört zu keinem Bereich", (path) => {
    expect(placeOf(path)).toBeUndefined();
  });

  it("findet nur vorhandene Tabs und Module", () => {
    expect(tabAt("/trends")).toMatchObject({ area: { name: "Heute" }, tab: { name: "Trends" } });
    expect(() => tabAt("/trends/schlaf")).toThrow();
    expect(findModule("/trends", "schlaf")?.module.name).toBe("Schlaf");
    expect(findModule("/trends", "gibt-es-nicht")).toBeUndefined();
  });

  it("nennt die Stufen so wie tasks/todo.md", () => {
    const todo = readFileSync("tasks/todo.md", "utf8");
    for (const { module } of modules) expect(todo).toContain(`## Stufe ${module.stage}: ${stageName(module.stage)}`);
  });

  it.each(modules.map(({ module }) => [module.name, module.color]))("Symbol von „%s“ hebt sich von %s ab", (_name, color) => {
    expect(contrast("rgb(255, 255, 255)", rgb(color))).toBeGreaterThanOrEqual(4.5);
  });
});
