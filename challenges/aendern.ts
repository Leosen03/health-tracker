import "server-only";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { Told } from "../freunde/aktionen";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { isId } from "../tagebuch/eintrag";

/** Auch nach einem Fehler kann alles gespeichert sein, etwa wenn nur die Antwort zu spät kam. */
export const UNCLEAR = { error: "Das hat nicht geklappt. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };
export const GONE = { error: "Das geht nicht mehr. Hier steht der aktuelle Stand." };

/**
 * Ruft eine Funktion der Datenbank auf und sagt, was daraus wurde. `area` steht im Protokoll.
 * Alle Angaben kommen aus dem Browser, deshalb die Prüfung der Kennungen. Was mit ihnen erlaubt ist, entscheidet die Datenbank.
 */
export async function change(area: string, name: string, ids: Record<string, string>, values: Record<string, unknown>, tell: (answer: unknown) => Told | { next: string }, unclear: Told = UNCLEAR): Promise<Told> {
  let told: Told | { next: string };
  try {
    await requirePerson();
    if (!Object.values(ids).every(isId)) throw new Error("Ungültige Kennung");
    const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc(name, { ...ids, ...values })));
    if (error) throw error;
    told = tell(data);
  } catch (error) {
    explain(area, error); // Protokolliert den Fehler und gibt Weiterleitungen weiter.
    told = unclear;
  }
  refresh();
  if ("next" in told) redirect(told.next);
  return told;
}
