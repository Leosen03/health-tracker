import "server-only";
import { explain } from "../konto/fehler";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { type Shared, readable } from "./geteilt";

/** Alles Geteilte aus den eigenen Gruppen, das neueste zuerst. Eine Störung ist hier kein Fehler der ganzen Seite: „Wir“ geht auch ohne. */
export async function getShared(): Promise<Shared[] | "unreachable"> {
  try {
    const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("my_shared_items")));
    if (error) throw error;
    return readable(data as Shared[]);
  } catch (error) {
    explain("Pläne und Rezepte", error);
    return "unreachable";
  }
}
