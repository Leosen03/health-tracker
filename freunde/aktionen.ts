"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { Refused } from "../gewicht/messung";
import { lock } from "../gewicht/schloss";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { MAX_PICTURE } from "./bild";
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

type Done = { done: true } | { error: string };

/** Speichert ein Profilbild verschlüsselt. Zugeschnitten hat es schon der Browser, hier zählt nur, dass es klein und ein JPEG ist. */
export async function savePicture(form: FormData): Promise<Done> {
  try {
    await requirePerson();
    const file = form instanceof FormData ? form.get("picture") : null;
    const bytes = file instanceof Blob && file.size <= MAX_PICTURE ? new Uint8Array(await file.arrayBuffer()) : undefined;
    // Jedes JPEG beginnt so.
    if (bytes?.[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { error: "Dieses Bild lässt sich nicht verwenden. Nimm ein anderes." };
    const id = randomUUID();
    if (!(await setPicture(id, lock(bytes, id)))) return { error: "Wähle zuerst einen Benutzernamen." };
  } catch (error) {
    if (error instanceof Refused) {
      console.error("Profilbild: FOTO_SCHLUESSEL fehlt oder ist ungültig");
      return { error: "Bilder sind noch nicht eingerichtet. Dein Profil funktioniert auch ohne." };
    }
    explain("Profilbild", error);
    refresh();
    return UNCLEAR;
  }
  refresh();
  return { done: true };
}

export async function removePicture(): Promise<Done> {
  try {
    await requirePerson();
    await setPicture(null, null);
  } catch (error) {
    explain("Profilbild", error);
    refresh();
    return UNCLEAR;
  }
  refresh();
  return { done: true };
}

async function setPicture(id: string | null, content: string | null) {
  const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("set_picture", { p_picture: id, p_content: content })));
  if (error) throw error;
  return data as boolean;
}
