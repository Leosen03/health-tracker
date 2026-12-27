import "server-only";
import { unlock } from "../gewicht/schloss";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";

/** Inhalt eines Bildes. Ob man es sehen darf, prüft die Datenbank bei jedem Abruf. Fehlt es oder lässt es sich nicht öffnen, kommt nichts zurück. */
export async function readPicture(id: string) {
  const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("picture_of", { p_picture: id })));
  if (error) throw error;
  if (!data) return;
  try {
    return new Uint8Array(unlock(data, id));
  } catch (error) {
    console.error("Profilbild lesen:", (error as Error).name);
  }
}

/** Für „Daten herunterladen“: das eigene Bild als lesbares JPEG in Base64. Was sich nicht öffnen lässt, bleibt verschlüsselt. */
export function openPicture<T extends { picture: string | null; picture_content: string | null }>(profile: T) {
  if (!profile.picture || !profile.picture_content) return profile;
  try {
    return { ...profile, picture_content: unlock(profile.picture_content, profile.picture).toString("base64") };
  } catch {
    return { ...profile, encrypted: true };
  }
}
