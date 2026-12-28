"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { type GroupMetric, allMetrics, isGroupMetric } from "../freigaben/messwerte";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { isId } from "../tagebuch/eintrag";
import type { Told } from "./aktionen";
import { MAX_GROUP_NAME, isGroupName } from "./gruppenname";

const groupHref = (id: string) => `/wir/gruppe/${id}`;
const BAD_NAME = { error: `Gib der Gruppe einen Namen mit höchstens ${MAX_GROUP_NAME} Zeichen.` };
/** Auch nach einem Fehler kann alles gespeichert sein, etwa wenn nur die Antwort zu spät kam. */
const UNCLEAR = { error: "Das hat nicht geklappt. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };

/** Grenzen, die für jede Person gelten (20270118000000_grenzen.sql). */
const LIMITS: Record<string, Told> = {
  HT001: { error: "Mehr als zehn Gruppen gehen nicht. Tritt zuerst aus einer aus." },
  HT002: { error: "Mehr als 20 offene Einladungen gehen nicht. Ziehe eine zurück oder warte auf eine Antwort." },
};

/**
 * Ruft eine Funktion der Datenbank auf. Alle Angaben kommen aus dem Browser, deshalb die Prüfung der Kennungen.
 * Was mit ihnen erlaubt ist, entscheidet die Datenbank. `next` ist die Seite danach, sonst bleibt man hier und sieht den neuen Stand.
 */
async function change(name: string, ids: Record<string, string>, values: Record<string, unknown>, tell: (answer: unknown) => Told | { next: string }, unclear: Told = UNCLEAR): Promise<Told> {
  let told: Told | { next: string };
  try {
    await requirePerson();
    if (!Object.values(ids).every(isId)) throw new Error("Ungültige Kennung");
    const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc(name, { ...ids, ...values })));
    const limit = LIMITS[error?.code ?? ""];
    if (error && !limit) throw error;
    told = limit ?? tell(data);
  } catch (error) {
    explain("Gruppen", error); // Protokolliert den Fehler und gibt Weiterleitungen weiter.
    told = unclear;
  }
  refresh();
  if ("next" in told) redirect(told.next);
  return told;
}

const tidy = (name: unknown) => (typeof name === "string" ? name.trim() : "");

/** Erstellt eine Gruppe und öffnet sie. Die Kennung kommt aus der App: So entsteht auch bei doppeltem Senden nur eine. */
export async function createGroup(id: string, name: string, metrics: GroupMetric[]): Promise<Told> {
  if (!isGroupName(tidy(name))) return BAD_NAME;
  if (!Array.isArray(metrics) || !metrics.every(isGroupMetric) || new Set(metrics).size !== metrics.length) return UNCLEAR;
  if (metrics.length === 0) return { error: "Wähle mindestens einen Messwert." };
  return change("create_group", { p_id: id }, { p_name: tidy(name), p_metrics: metrics }, (answer) => (answer === "no_name" ? { error: "Wähle zuerst einen Benutzernamen." } : { next: groupHref(id) }),
    { error: "Das hat nicht geklappt. Versuch es noch einmal. Doppelt entsteht die Gruppe dabei nicht." });
}

const invitations: Record<string, Told> = {
  invited: { said: "Die Einladung ist verschickt." },
  member: { said: "Diese Person ist schon dabei." },
  full: { error: "Alle vier Plätze sind belegt. Offene Einladungen zählen mit." },
  not_friend: { error: "Einladen kannst du nur Freunde." },
  gone: { error: "Das geht nicht mehr. Hier steht der aktuelle Stand." },
};
export const inviteFriend = async (group: string, person: string): Promise<Told> => change("invite_to_group", { p_group: group, p_person: person }, {}, (answer) => invitations[answer as string]!);

/** Zugesagt wird genau zu den Messwerten, die in der Einladung standen. Stimmen sie nicht mehr, lehnt die Datenbank ab. */
export async function answerInvite(group: string, accept: boolean, metrics: GroupMetric[]): Promise<Told> {
  if (typeof accept !== "boolean" || !Array.isArray(metrics) || !metrics.every(isGroupMetric)) return UNCLEAR;
  return change("answer_invite", { p_group: group }, { p_accept: accept, p_metrics: allMetrics.filter((metric) => metrics.includes(metric)) }, (done) =>
    done ? { next: accept ? groupHref(group) : "/wir" } : { error: "Die Einladung hat sich geändert. Hier steht der aktuelle Stand." });
}

export const leaveGroup = async (group: string): Promise<Told> => change("leave_group", { p_group: group }, {}, () => ({ next: "/wir" }));

const remove = (group: string, person: string, said: string) => change("remove_member", { p_group: group, p_person: person }, {}, (done) => (done ? { said } : { error: "Das geht nicht mehr. Hier steht der aktuelle Stand." }));
export const removeMember = async (group: string, person: string): Promise<Told> => remove(group, person, "Die Person ist nicht mehr in der Gruppe.");
/** Für die Datenbank dasselbe. */
export const withdrawInvite = async (group: string, person: string): Promise<Told> => remove(group, person, "Die Einladung ist zurückgezogen.");

export async function renameGroup(group: string, name: string): Promise<Told> {
  if (!isGroupName(tidy(name))) return BAD_NAME;
  return change("rename_group", { p_group: group }, { p_name: tidy(name) }, (done) => (done ? { said: "Gespeichert." } : { error: "Umbenennen kann nur, wer die Gruppe leitet." }));
}
