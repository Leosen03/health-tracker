"use server";

import { refresh } from "next/cache";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { isName, tidyName } from "./name";

const DUPLICATE = "23505";

/** Auch nach einem Fehler kann alles gespeichert sein, etwa wenn nur die Antwort zu spät kam. */
const UNCLEAR = { error: "Das hat nicht geklappt. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };

/** Wählt oder ändert den Benutzernamen und gibt ihn so zurück, wie er gespeichert ist. Der Text kommt aus dem Browser, deshalb die Prüfung. */
export async function saveUsername(text: string): Promise<{ name: string } | { error: string }> {
  const name = typeof text === "string" ? tidyName(text) : "";
  try {
    await requirePerson();
    if (!isName(name)) return { error: "Nimm 3 bis 20 Zeichen: a bis z, Ziffern und Unterstrich." };
    const { error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("set_username", { p_username: name })));
    if (error?.code === DUPLICATE) return { error: "Diesen Namen gibt es schon. Wähle einen anderen." };
    if (error) throw error;
  } catch (error) {
    explain("Benutzername", error); // Protokolliert den Fehler und gibt Weiterleitungen weiter.
    refresh();
    return UNCLEAR;
  }
  refresh();
  return { name };
}
