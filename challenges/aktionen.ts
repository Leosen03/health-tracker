"use server";

import type { Told } from "../freunde/aktionen";
import { GONE, UNCLEAR, change } from "./aendern";
import { type ChallengeMetric, type Kind, lengths, metricsFor } from "./challenge";

const AREA = "Challenges", HOME = "/wir/challenges";

export type NewChallenge = { group: string; kind: Kind; metric: ChallengeMetric; days: number; goal: number };

/** Startet heute und öffnet die Challenge. Die Kennung kommt aus der App: So entsteht auch bei doppeltem Senden nur eine. */
export async function startChallenge(id: string, wish: NewChallenge): Promise<Told> {
  const { group, kind, metric, days, goal } = wish ?? {};
  if (!Object.hasOwn(metricsFor, kind) || !metricsFor[kind].includes(metric) || !lengths.includes(days) || !Number.isSafeInteger(goal) || goal < 1) return UNCLEAR;
  return change(AREA, "create_challenge", { p_id: id, p_group: group }, { p_kind: kind, p_metric: metric, p_days: days, p_goal: goal }, (answer) =>
    answer === "created" ? { next: `${HOME}/${id}` } : answer === "full" ? { error: "In dieser Gruppe laufen schon drei Challenges. Warte, bis eine endet." } : GONE,
    { error: "Das hat nicht geklappt. Versuch es noch einmal. Doppelt entsteht die Challenge dabei nicht." });
}

/** Der Messwert gehört zur Zusage: Hat sich die Challenge inzwischen geändert, gilt sie nicht. */
export async function joinChallenge(id: string, join: boolean, metric: ChallengeMetric): Promise<Told> {
  if (typeof join !== "boolean") return UNCLEAR;
  return change(AREA, "join_challenge", { p_challenge: id }, { p_join: join, p_metric: metric }, (done) => (done ? { said: join ? "Du bist dabei." : "Du machst nicht mehr mit. Deine Summe ist für die anderen weg." } : GONE));
}

export const deleteChallenge = async (id: string): Promise<Told> => change(AREA, "delete_challenge", { p_challenge: id }, {}, (done) => (done ? { next: HOME } : GONE));
