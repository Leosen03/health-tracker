import "server-only";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { type Block, readHome } from "./startseite";

/** Die Bausteine von „Heute“ in ihrer Reihenfolge. `null` heißt Störung. */
export async function getHome(): Promise<{ home: Block[]; own: boolean } | null> {
  try {
    const supabase = await getAuthClient();
    const { data, error } = await answerInTime(Promise.resolve(supabase.from("settings").select("home")));
    if (error) throw error;
    const stored: unknown = data[0]?.home;
    return { home: readHome(stored), own: Array.isArray(stored) };
  } catch (error) {
    console.error("Startseite nicht lesbar:", (error as { code?: string })?.code ?? "keine Antwort");
    return null;
  }
}
