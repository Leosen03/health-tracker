import "server-only";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";

export type Circle = {
  /** Fehlt, solange kein Benutzername gewählt ist. */
  profile: { id: string; username: string } | null;
};

/** Alles über einen selbst und die eigenen Freunde. Wessen Daten das sind, entscheidet die Datenbank anhand der Anmeldung. */
export async function getCircle(): Promise<Circle> {
  const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("my_circle")));
  if (error) throw new Error(`Freunde nicht lesbar: ${error.code}`);
  return data;
}
