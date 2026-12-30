"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { Refused } from "../gewicht/messung";
import { lock } from "../gewicht/schloss";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { isId } from "../tagebuch/eintrag";
import { MAX_PHOTO, isBarePhoto } from "./foto";

type Result = { error: string } | { done: true };

/** Der Platz für Fotos ist voll (20270118000000_grenzen.sql). */
const FULL = "HT003";
/** Auch nach einem Fehler kann alles gespeichert sein, etwa wenn nur die Antwort zu spät kam. */
const UNCLEAR = { error: "Das hat nicht geklappt. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };

/** Speichert oder ersetzt das Foto eines Rezepts. Doppelt gesendet bleibt es ein Foto, denn jedes Rezept hat höchstens eins. */
export async function saveRecipePhoto(form: FormData): Promise<Result> {
  try {
    await requirePerson();
    const [recipe, file] = form instanceof FormData ? [form.get("recipe"), form.get("photo")] : [];
    if (!isId(recipe)) return { error: "Das Rezept gibt es nicht mehr." };
    const bytes = file instanceof Blob && file.size <= MAX_PHOTO ? new Uint8Array(await file.arrayBuffer()) : undefined;
    // Verkleinert und bereinigt hat es schon der Browser. Kommt etwas anderes an, war es nicht die App.
    if (!bytes || !isBarePhoto(bytes)) return { error: "Dieses Foto lässt sich nicht verwenden. Nimm ein anderes." };
    const id = randomUUID();
    const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("save_recipe_photo", { p_recipe: recipe, p_id: id, p_content: lock(bytes, id) })));
    if (error?.code === FULL) return { error: "Dein Platz für Fotos ist voll. Neuer entsteht, wenn du Fotos von Rezepten entfernst oder ältere Gewichtsmessungen mit Fotos löschst." };
    if (error) throw error;
    if (!data) return { error: "Das Rezept gibt es nicht mehr." };
  } catch (error) {
    if (error instanceof Refused) {
      console.error("Rezeptfoto: FOTO_SCHLUESSEL fehlt oder ist ungültig");
      return { error: "Fotos sind noch nicht eingerichtet. Das Rezept funktioniert auch ohne." };
    }
    explain("Rezeptfoto", error); // Protokolliert den Fehler und gibt Weiterleitungen weiter.
    refresh();
    return UNCLEAR;
  }
  refresh();
  return { done: true };
}

/** Entfernt genau das Foto, das auf der Seite stand. Hat ein anderes Gerät es inzwischen ersetzt, bleibt das neue und wird sichtbar. */
export async function removeRecipePhoto(id: string): Promise<Result> {
  try {
    await requirePerson();
    if (!isId(id)) return UNCLEAR;
    const { error } = await answerInTime(Promise.resolve((await getAuthClient()).from("recipe_photos").delete().eq("id", id).select("id")));
    if (error) throw error;
  } catch (error) {
    explain("Rezeptfoto", error);
    refresh();
    return UNCLEAR;
  }
  refresh();
  return { done: true };
}
