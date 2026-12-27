const average = "Dein Schnitt der letzten 30 Tage";
/** Was eine Gruppe teilen kann und was sie davon sieht, in der Reihenfolge der Datenbank. */
export const groupMetrics = {
  steps: { name: "Schritte", shows: average, icon: "steps", color: "#b84f14" },
  sleep_minutes: { name: "Schlafdauer", shows: average, icon: "moon", color: "#5856d6" },
  resting_hr: { name: "Ruhepuls", shows: average, icon: "heart", color: "#d7263d" },
  hrv_sdnn: { name: "HRV der Apple Watch", shows: average, icon: "pulse", color: "#a046b8" },
  hrv_garmin: { name: "HRV der Garmin-Uhr", shows: average, icon: "pulse", color: "#a046b8" },
  weight: { name: "Gewicht", shows: "Nur deine neueste Zahl mit Datum", icon: "scale", color: "#1b7d92" },
  gym: { name: "Gym", shows: "An wie vielen Tagen du im Gym warst, nicht was du trainiert hast", icon: "dumbbell", color: "#bf4009" },
} as const;
export type GroupMetric = keyof typeof groupMetrics;
export const allMetrics = Object.keys(groupMetrics) as GroupMetric[];
export const isGroupMetric = (value: unknown): value is GroupMetric => typeof value === "string" && Object.hasOwn(groupMetrics, value);
