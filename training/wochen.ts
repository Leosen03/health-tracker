import { type Progress, mondayOf, volumeOf } from "./fortschritt";
import type { Load } from "./muskeln";
import { exerciseOf } from "./uebungen";

/** `muscles` sind Sätze je Muskel: Hauptmuskeln zählen ganz, helfende halb, wie im Plan. */
export type MuscleWeek = { week: string; sets: number; muscles: Load };

/** Kraftsätze je Woche, ältere zuerst. Eine Woche ohne Training ist wirklich 0. */
export function muscleWeeks(list: Progress[], today: string, days: number): MuscleWeek[] {
  const weeks = new Map(volumeOf([], today, days).map(({ week }): [string, MuscleWeek] => [week, { week, sets: 0, muscles: {} }]));
  for (const { exercise, points } of list) {
    const known = exerciseOf(exercise);
    if (!known) continue;
    for (const { day, sets } of points) {
      const week = weeks.get(mondayOf(day));
      if (!week) continue;
      week.sets += sets;
      for (const muscle of known.main) week.muscles[muscle] = (week.muscles[muscle] ?? 0) + sets;
      for (const muscle of known.support) week.muscles[muscle] = (week.muscles[muscle] ?? 0) + sets / 2;
    }
  }
  return [...weeks.values()];
}
