import "server-only";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import type { MemberValues } from "./gruppenvergleich";

/** Fertige Ergebnisse einer Gruppe. Wer nicht beigetreten ist, bekommt `null`, geprüft bei jedem Aufruf in der Datenbank. */
export async function getGroupValues(group: string): Promise<MemberValues[] | null> {
  const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("compare_group", { p_group: group })));
  if (error) throw new Error(`Vergleich nicht lesbar: ${error.code}`);
  return data as MemberValues[] | null;
}
