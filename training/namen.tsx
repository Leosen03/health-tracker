"use client";

import { type ReactNode, createContext, useContext, useMemo } from "react";
import type { Own } from "./eigene";
import { type Exercise, catalog, exerciseOf } from "./uebungen";

const Known = createContext<Own[]>([]);

/** Gibt den Trainingsseiten die eigenen Übungen. Steht im Layout, damit jede Seite darunter die Namen kennt. */
export const OwnExercises = ({ list, children }: { list: Own[]; children: ReactNode }) => <Known value={list}>{children}</Known>;

/** Der Name einer Übung, auch einer eigenen. */
export function useNames() {
  const own = useContext(Known);
  return useMemo(() => {
    const names = new Map(own.map(({ key, name }) => [key, name]));
    return (key: string) => names.get(key) ?? exerciseOf(key)?.name ?? key;
  }, [own]);
}

/** Alle Übungen zum Auswählen, die eigenen zuerst. */
export function useCatalog(): Exercise[] {
  const own = useContext(Known);
  return useMemo(() => [...own.flatMap(({ key, name, hidden }) => (hidden ? [] : [{ ...exerciseOf(key)!, name }])), ...catalog], [own]);
}
