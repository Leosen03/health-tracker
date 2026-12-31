"use server";

import { GONE, UNCLEAR, change } from "../challenges/aendern";
import type { Told } from "../freunde/aktionen";
import { MAX_OWN } from "../training/eigene";
import type { Kind } from "./geteilt";

const AREA = "Pläne und Rezepte", HOME = "/wir/plaene";

/** Teilt eine Kopie des eigenen Plans oder Rezepts und öffnet sie. Den Inhalt liest die Datenbank selbst, aus dem Browser kommen nur Kennungen. */
export async function shareItem(id: string, group: string, kind: Kind, source: string): Promise<Told> {
  if (kind !== "plan" && kind !== "recipe") return UNCLEAR;
  return change(AREA, "share_item", { p_id: id, p_group: group, p_source: source }, { p_kind: kind }, (answer) =>
    answer === "shared" ? { next: `${HOME}/${id}` }
      : answer === "full" ? { error: "Du teilst in dieser Gruppe schon 20 Pläne und Rezepte. Zieh zuerst etwas zurück." }
      : answer === "missing" ? { error: kind === "plan" ? "Diesen Plan gibt es bei dir nicht mehr." : "Dieses Rezept gibt es bei dir nicht mehr." } : GONE,
    { error: "Das hat nicht geklappt. Versuch es noch einmal. Doppelt geteilt wird dabei nichts." });
}

/** Legt eine eigene Kopie an. Zweimal gesendet entsteht nur eine. */
export const takeItem = async (id: string): Promise<Told> => change(AREA, "take_shared_item", { p_id: id }, {}, (answer) =>
  answer === "taken" ? { said: "Übernommen. Deine Kopie gehört nur dir." }
    : answer === "full" ? { error: "Mehr als 20 Pläne gehen nicht. Lösch zuerst einen alten." }
    : answer === "exercises" ? { error: `Mit diesem Plan hättest du mehr als ${MAX_OWN} eigene Übungen. So viele gehen nicht.` } : GONE,
  { error: "Das hat nicht geklappt. Versuch es noch einmal. Doppelt entsteht die Kopie dabei nicht." });

export const withdrawItem = async (id: string): Promise<Told> => change(AREA, "withdraw_shared_item", { p_id: id }, {}, (done) => (done ? { next: HOME } : GONE));
