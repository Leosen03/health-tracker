"use server";

import { refresh } from "next/cache";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { parseHome, storedHome } from "./startseite";

const DUPLICATE = "23505";

/** Speichert die ganze Auswahl. Zweimal senden ändert nichts, bei zwei Geräten gilt die letzte. */
export async function saveHome(draft: unknown): Promise<{ error: string } | { done: true }> {
  try {
    const { id } = await requirePerson();
    const parsed = parseHome(draft);
    if (parsed === undefined) return { error: "Lade die Seite neu und versuch es noch einmal." };
    const home = storedHome(parsed);
    const supabase = await getAuthClient();
    const change = () => answerInTime(Promise.resolve(supabase.from("settings").update({ home }).eq("person_id", id).select("home")));
    const changed = await change();
    if (changed.error) return explain("Startseite", changed.error);
    if (changed.data!.length === 0) {
      let { error } = await answerInTime(Promise.resolve(supabase.from("settings").insert({ home })));
      // Ein zweites Gerät hat gleichzeitig zum ersten Mal gespeichert, die Startseite oder die Uhr.
      if (error?.code === DUPLICATE) ({ error } = await change());
      if (error) return explain("Startseite", error);
    }
  } catch (error) {
    return explain("Startseite", error);
  }
  refresh();
  return { done: true };
}
