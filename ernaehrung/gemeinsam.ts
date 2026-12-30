"use client";

import { useRef } from "react";
import { useToday } from "../gewohnheiten/haken";
import { shiftDay } from "../heute/rechnen";
import { type Meal, withPlace } from "./mahlzeit";

export const PAGE = "/eintragen/ernaehrung";
export const RECIPES = `${PAGE}/rezepte`;
export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Der gezeigte Tag: aus der Adresse, sonst heute. Was heute ist, sagt das Gerät, künftige Tage gibt es nicht. */
export function useDay(tag: string | undefined, first: string) {
  const today = useToday(first);
  return { today, day: tag && tag < today ? tag : today };
}

/** Die Adresse eines Tages, auf Wunsch mit einer Mahlzeit. Heute steht nie darin, sonst zeigte ein Lesezeichen morgen den falschen Tag. */
export function dayHref(day: string, today: string, { path = PAGE, meal }: { path?: string; meal?: Meal } = {}) {
  return withPlace(path, { tag: day === today ? undefined : day, meal });
}

export function dayName(day: string, today: string) {
  if (day === today) return "Heute";
  if (day === shiftDay(today, -1)) return "Gestern";
  const year = day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric";
  return new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

/**
 * Kennung für einen Eintrag. Nach einem Fehler behält dieselbe Eingabe ihre Kennung: Kam der erste Versuch doch an, bleibt es ein Eintrag.
 * Eine andere Eingabe ist immer ein neuer Eintrag. Mit der alten Kennung ginge sie still verloren.
 * Dasselbe gilt, wenn die Kennung schon in `saved` steht: Der Eintrag ist angekommen und zu sehen, noch einmal ist also Absicht.
 */
export function useAttempt(saved: { id: string }[] = []) {
  const last = useRef<{ input: string; id: string }>(undefined);
  return {
    idFor(input: string) {
      if (last.current?.input !== input || saved.some(({ id }) => id === last.current?.id)) last.current = { input, id: crypto.randomUUID() };
      return last.current.id;
    },
    finish: () => void (last.current = undefined),
  };
}
export type Attempt = ReturnType<typeof useAttempt>;
