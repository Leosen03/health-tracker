"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { Told } from "../freunde/aktionen";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { isId } from "../tagebuch/eintrag";
import { type ChallengeMetric, type Kind, lengths, metricsFor } from "./challenge";

const HOME = "/wir/challenges";
/** Auch nach einem Fehler kann alles gespeichert sein, etwa wenn nur die Antwort zu spät kam. */
const UNCLEAR = { error: "Das hat nicht geklappt. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };
const GONE = { error: "Das geht nicht mehr. Hier steht der aktuelle Stand." };

/** Alle Angaben kommen aus dem Browser, deshalb die Prüfung. Was mit ihnen erlaubt ist, entscheidet die Datenbank. */
async function change(name: string, ids: Record<string, string>, values: Record<string, unknown>, tell: (answer: unknown) => Told | { next: string }, unclear: Told = UNCLEAR): Promise<Told> {
  let told: Told | { next: string };
  try {
    await requirePerson();
    if (!Object.values(ids).every(isId)) throw new Error("Ungültige Kennung");
    const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc(name, { ...ids, ...values })));
    if (error) throw error;
    told = tell(data);
  } catch (error) {
    explain("Challenges", error); // Protokolliert den Fehler und gibt Weiterleitungen weiter.
    told = unclear;
  }
  refresh();
  if ("next" in told) redirect(told.next);
  return told;
}

export type NewChallenge = { group: string; kind: Kind; metric: ChallengeMetric; days: number; goal: number };

/** Startet heute und öffnet die Challenge. Die Kennung kommt aus der App: So entsteht auch bei doppeltem Senden nur eine. */
export async function startChallenge(id: string, wish: NewChallenge): Promise<Told> {
  const { group, kind, metric, days, goal } = wish ?? {};
  if (!Object.hasOwn(metricsFor, kind) || !metricsFor[kind].includes(metric) || !lengths.includes(days) || !Number.isSafeInteger(goal) || goal < 1) return UNCLEAR;
  return change("create_challenge", { p_id: id, p_group: group }, { p_kind: kind, p_metric: metric, p_days: days, p_goal: goal }, (answer) =>
    answer === "created" ? { next: `${HOME}/${id}` } : answer === "full" ? { error: "In dieser Gruppe laufen schon drei Challenges. Warte, bis eine endet." } : GONE,
    { error: "Das hat nicht geklappt. Versuch es noch einmal. Doppelt entsteht die Challenge dabei nicht." });
}

/** Der Messwert gehört zur Zusage: Hat sich die Challenge inzwischen geändert, gilt sie nicht. */
export async function joinChallenge(id: string, join: boolean, metric: ChallengeMetric): Promise<Told> {
  if (typeof join !== "boolean") return UNCLEAR;
  return change("join_challenge", { p_challenge: id }, { p_join: join, p_metric: metric }, (done) => (done ? { said: join ? "Du bist dabei." : "Du machst nicht mehr mit. Deine Summe ist für die anderen weg." } : GONE));
}

export const deleteChallenge = async (id: string): Promise<Told> => change("delete_challenge", { p_challenge: id }, {}, (done) => (done ? { next: HOME } : GONE));
