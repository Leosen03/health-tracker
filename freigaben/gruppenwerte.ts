import "server-only";
import { explain } from "../konto/fehler";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import type { MemberValues } from "./gruppenvergleich";

/**
 * Fertige Ergebnisse einer Gruppe. Wer nicht beigetreten ist, bekommt `null`, geprüft bei jedem Aufruf in der Datenbank.
 * Eine Störung ist hier kein Fehler der ganzen Seite: Austreten muss auch dann gehen.
 */
export async function getGroupValues(group: string): Promise<MemberValues[] | null | "unreachable"> {
  try {
    const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("compare_group", { p_group: group })));
    if (error) throw error;
    return data as MemberValues[] | null;
  } catch (error) {
    explain("Vergleich", error);
    return "unreachable";
  }
}
