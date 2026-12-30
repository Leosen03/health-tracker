import type { IconName } from "./symbole";

export type Module = {
  slug: string;
  name: string;
  short: string;
  icon: IconName;
  color: string;
  stage: Stage;
  points: string[];
  source: string;
  /** Nur bei fertigen Modulen, deren Seite woanders liegt. Dann entfällt der Hinweis auf die Stufe. */
  href?: string;
  /** Die Seite hat einen eigenen Aufbau ohne den Rahmen der App. Dann lädt der Browser sie ganz normal. */
  standalone?: true;
};
export type Tab = {
  name: string;
  href: string;
  modules: Module[];
};
/** Ein Punkt in der Leiste. Seine Adresse ist die des ersten Tabs. Mit nur einem Tab zeigt die Seite keine Tabs. */
export type Area = { name: string; icon: IconName; tabs: [Tab, ...Tab[]] };

/** Nur Stufen, deren Module schon eine Vorschau in der App haben. */
const stages = {
  2: "Schlaf, Herz und Archiv",
  6: "Freunde und Gruppen",
  9: "Ausbau",
};
export type Stage = keyof typeof stages;
export const stageName = (stage: Stage) => stages[stage];

/**
 * Die Navigation und alles, was darunter liegt: die Leiste, die Tabs darin und die Module eines Tabs.
 * Ein Modul bekommt seine echte Seite, indem man sie anlegt, etwa `app/trends/schlaf/page.tsx`:
 * Sie geht der Vorschauseite aus `[modul]` automatisch vor.
 */
export const areas: Area[] = [
  {
    name: "Heute", icon: "sun", tabs: [
      { name: "Übersicht", href: "/", modules: [] },
      {
        name: "Trends", href: "/trends", modules: [
          {
            slug: "schlaf", name: "Schlaf", short: "Phasen, Schlafkonto, Schlafzeiten", icon: "moon", color: "#5856d6", stage: 2, source: "Apple Watch und Garmin", href: "/trends/schlaf",
            points: ["Wie lange und wie regelmäßig du schläfst", "Tief-, Kern- und REM-Phasen", "Schlafdefizit über mehrere Tage"],
          },
          {
            slug: "herz", name: "Herz und Körper", short: "Ruhepuls und HRV", icon: "heart", color: "#d7263d", stage: 2, source: "Apple Watch und Garmin, soweit die Uhr sie misst", href: "/trends/herz",
            points: ["Ruhepuls mit deinem üblichen Bereich", "HRV im Vergleich mit deinem Schnitt", "Verlauf über Woche, Monat und Jahr"],
          },
          {
            slug: "gewicht", name: "Gewicht", short: "Verlauf, Fotos und Messungen", icon: "scale", color: "#a046b8", stage: 2, source: "Von Hand eingetragen", href: "/trends/gewicht", standalone: true,
            points: ["Gewichtsverlauf mit Ziel und Prognose", "Fotos im Vergleich", "Umfänge und geschätztes Körperfett"],
          },
          {
            slug: "archiv", href: "/trends/archiv", name: "Archiv", short: "Alle alten Health-Daten", icon: "archive", color: "#6e6e73", stage: 2, source: "Komplettexport aus Apple Health",
            points: ["Tages- und Stundenwerte aus allen Jahren", "In denselben Diagrammen wie die neuen Werte"],
          },
          {
            slug: "jahresrueckblick", name: "Jahresrückblick", short: "Rekorde und Entwicklung", icon: "star", color: "#b25e00", stage: 9, source: "Alle eigenen Werte",
            points: ["Rekorde des Jahres", "Entwicklung über zwölf Monate", "Die schönsten Trainings"],
          },
        ],
      },
    ],
  },
  {
    name: "Einträge", icon: "pen", tabs: [
      { name: "Tagebuch", href: "/tagebuch", modules: [] },
      { name: "Gewohnheiten", href: "/eintragen/gewohnheiten", modules: [] },
      { name: "Atemübung", href: "/eintragen/atemuebung", modules: [] },
    ],
  },
  { name: "Ernährung", icon: "fork", tabs: [{ name: "Kalorientracker", href: "/eintragen/ernaehrung", modules: [] }, { name: "Rezepte", href: "/eintragen/ernaehrung/rezepte", modules: [] }] },
  {
    name: "Training", icon: "dumbbell", tabs: [
      { name: "Übersicht", href: "/eintragen/training", modules: [] },
      { name: "Läufe", href: "/eintragen/training/laeufe", modules: [] },
      { name: "Übungen", href: "/eintragen/training/uebungen", modules: [] },
    ],
  },
  {
    name: "Wir", icon: "circles", tabs: [
      {
        name: "Wir", href: "/wir", modules: [
          {
            slug: "challenges", name: "Challenges", short: "Gegeneinander und zusammen", icon: "trophy", color: "#b25e00", stage: 6, source: "Werte, die eure Gruppe teilt",
            points: ["Bestenliste", "Gemeinsame Ziele"],
          },
          {
            slug: "plaene", name: "Pläne und Rezepte", short: "Kopien für deine Gruppen", icon: "copy", color: "#2b7a4f", stage: 6, source: "Eigene Pläne und Rezepte",
            points: ["Trainingspläne und Rezepte als Kopie teilen", "Das Original bleibt unverändert"],
          },
        ],
      },
    ],
  },
];

export const areaHref = (area: Area) => area.tabs[0].href;
export const moduleHref = (tab: Tab, module: Module) => module.href ?? `${tab.href}/${module.slug}`;

const places = areas.flatMap((area) => area.tabs.map((tab) => ({ area, tab })));
/** Morgen- und Abendbericht gehören zu „Heute“, alles andere außerhalb der Bereiche nicht, etwa das Konto. */
const isInside = (path: string, href: string) => (href === "/" ? ["/", "/morgen", "/abend"].includes(path) : path === href || path.startsWith(`${href}/`));

/** Bereich und Tab, zu denen eine Adresse gehört. Passen mehrere, gilt die genaueste. */
export const placeOf = (path: string) =>
  places.filter(({ tab }) => isInside(path, tab.href)).sort((a, b) => b.tab.href.length - a.tab.href.length)[0];

/** Der Tab mit genau dieser Adresse. */
export function tabAt(href: string) {
  const place = places.find(({ tab }) => tab.href === href);
  if (!place) throw new Error(`Unter ${href} liegt kein Tab`);
  return place;
}

export function findModule(tabHref: string, slug: string) {
  const { tab } = tabAt(tabHref);
  const found = tab.modules.find((module) => module.slug === slug);
  return found && { tab, module: found };
}
