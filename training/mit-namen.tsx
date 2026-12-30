import "server-only";
import type { ReactNode } from "react";
import { getOwnExercises } from "./daten";
import { OwnExercises } from "./namen";

/**
 * Gibt den Seiten darunter die eigenen Übungen. Lassen sie sich nicht laden, heißen sie überall „Eigene Übung“. Der Rest geht weiter.
 * Nie in ein Layout über einem `loading.tsx`: Das wird vorgeladen, und eine neue Übung fehlte dann in der Liste.
 */
export const WithOwnExercises = async ({ children }: { children: ReactNode }) => <OwnExercises list={(await getOwnExercises()) ?? []}>{children}</OwnExercises>;
