import "server-only";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";

export type Person = {
  /** Öffentliche Kennung, nicht die des Kontos. */
  id: string;
  username: string;
  /** Kennung des Bildes, die Adresse dazu baut `Avatar`. */
  picture: string | null;
};

/** `since` ist der Beginn der Freundschaft oder der Zeitpunkt der Anfrage. */
export type Friend = Person & { since: string };

export type Circle = {
  /** Fehlt, solange kein Benutzername gewählt ist. */
  profile: Person | null;
  friends: Friend[];
  /** Wer mich gefragt hat. */
  incoming: Friend[];
  /** Wen ich gefragt habe. */
  outgoing: Friend[];
};

/** Alles über einen selbst und die eigenen Freunde. Wessen Daten das sind, entscheidet die Datenbank anhand der Anmeldung. */
export async function getCircle(): Promise<Circle> {
  const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("my_circle")));
  if (error) throw new Error(`Freunde nicht lesbar: ${error.code}`);
  return data;
}
