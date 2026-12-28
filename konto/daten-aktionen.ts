"use server";

import { revalidatePath } from "next/cache";
import { isConsentRequired } from "./einwilligung";
import { explain } from "./fehler";
import { getAuthClient, requirePerson } from "./sitzung";
import { answerInTime } from "./supabase";
import { markConsent } from "./verwaltung";

/** Löscht alle Daten der angemeldeten Person. Das Wort prüft der Server, so wirkt kein versehentlicher Tipp. */
export async function deleteData(form: FormData): Promise<{ error: string } | { done: true }> {
  try {
    const { id, marked } = await requirePerson({ withoutConsent: true });
    const word = form.get("word");
    if (typeof word !== "string" || word.normalize("NFC").trim().toLowerCase() !== "löschen") return { error: "Tippe zur Bestätigung das Wort „löschen“ ein." };
    const supabase = await getAuthClient();
    // Zuerst: Scheitert danach das Löschen, ist wirklich noch alles da, und die App fragt nur noch einmal nach der Einwilligung.
    const ends = marked || isConsentRequired();
    if (ends) await markConsent(id, null);
    const { error } = await supabase.rpc("delete_my_data");
    if (error) return explain("Löschen", error);
    // Damit fragt dieses Gerät sofort nach der Einwilligung, andere spätestens nach einer Stunde. Gelöscht ist schon, eine Störung hier ändert daran nichts.
    if (ends) await answerInTime(supabase.auth.refreshSession()).catch((error) => explain("Neue Anmeldung", error));
  } catch (error) {
    return explain("Löschen", error);
  }
  revalidatePath("/konto");
  return { done: true };
}
