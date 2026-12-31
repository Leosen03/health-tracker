import "server-only";
import { explain } from "../konto/fehler";
import { getAuthClient } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import type { Challenge } from "./challenge";

/** Alle Challenges der eigenen Gruppen, die neueste zuerst. Eine Störung ist hier kein Fehler der ganzen Seite: „Wir“ geht auch ohne. */
export async function getChallenges(): Promise<Challenge[] | "unreachable"> {
  try {
    const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("my_challenges")));
    if (error) throw error;
    return data as Challenge[];
  } catch (error) {
    explain("Challenges", error);
    return "unreachable";
  }
}
