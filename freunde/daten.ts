import "server-only";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import type { GroupMetric } from "../freigaben/messwerte";

export type Person = {
  /** Öffentliche Kennung, nicht die des Kontos. */
  id: string;
  username: string;
  /** Kennung des Bildes, die Adresse dazu baut `Avatar`. */
  picture: string | null;
};

/** `since` ist der Beginn der Freundschaft oder der Zeitpunkt der Anfrage. */
export type Friend = Person & { since: string };

/** `since` ist der Beitritt. `lead`: Diese Person leitet die Gruppe. */
export type Member = Person & { since: string; lead: boolean };

/** Eine Gruppe, der man beigetreten ist. */
export type Group = {
  id: string;
  name: string;
  /** Diese Messwerte teilen alle Mitglieder, immer in derselben Reihenfolge. */
  metrics: GroupMetric[];
  /** Leite ich? */
  lead: boolean;
  /** Mich eingeschlossen, die Leitung zuerst. */
  members: Member[];
  /** Offene Einladungen. `mine`: Ich habe eingeladen. */
  invited: (Person & { since: string; mine: boolean })[];
};

/** Eine offene Einladung an mich. */
export type Invitation = {
  id: string;
  name: string;
  metrics: GroupMetric[];
  since: string;
  /** Wer eingeladen hat. Fehlt, wenn diese Person nicht mehr dabei ist. */
  by: string | null;
  members: Member[];
  /** So viele andere sind noch eingeladen. Wer, erfährt man erst als Mitglied. */
  open: number;
};

export type Circle = {
  /** Fehlt, solange kein Benutzername gewählt ist. */
  profile: Person | null;
  friends: Friend[];
  /** Wer mich gefragt hat. */
  incoming: Friend[];
  /** Wen ich gefragt habe. */
  outgoing: Friend[];
  groups: Group[];
  invitations: Invitation[];
};

/** Alles über einen selbst, die eigenen Freunde und Gruppen. Wessen Daten das sind, entscheidet die Datenbank anhand der Anmeldung. */
export async function getCircle(): Promise<Circle> {
  const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("my_circle")));
  if (error) throw new Error(`Freunde nicht lesbar: ${error.code}`);
  return data;
}
