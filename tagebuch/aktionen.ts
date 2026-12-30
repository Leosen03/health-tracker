"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { getDay, getFields } from "./daten";
import { type Write, changes, parseInput } from "./eingabe";
import { type Draft, type Field, MAX_FIELDS, isId, parseEntry, parseField } from "./eintrag";

const GONE = "Den Eintrag gibt es nicht mehr.";
/** So meldet Postgres eine Kennung, die es schon gibt: Dieselbe Eingabe kam ein zweites Mal. */
const DUPLICATE = "23505";

type Result = { error: string } | { done: true };

/**
 * Antwort auf eine Eingabe. `savedAt` ist die Uhr des Servers: Eine Seite, die danach gelesen wurde, kennt die Eingabe schon.
 * Ohne `final` lohnt sich ein neuer Versuch. „input“ heißt, diese Eingabe geht nie, „all“ heißt, hier ist jemand anderes angemeldet.
 */
export type Recorded = { done: true; savedAt: number } | { error: string; final?: "input" | "all" };

/** Der einzige Weg zum Speichern im Tagebuch. `owner` ist das Konto, in dem getippt wurde, denn eine Eingabe kann lange warten. */
export async function record(owner: string, raw: unknown): Promise<Recorded> {
  try {
    if ((await requirePerson()).id !== owner) return { error: "Hier ist inzwischen ein anderes Konto angemeldet. Was noch nicht gespeichert war, ist verworfen.", final: "all" };
    const parsed = parseInput(raw, (raw as { kind?: unknown } | null)?.kind === "field" ? await getFields() : [], new Date());
    if ("error" in parsed) return { ...parsed, final: "input" };
    const writes = changes(await getDay(parsed.input.day), parsed.input);
    if ("error" in writes) return { ...writes, final: "input" };
    for (const write of writes) {
      const { data, error } = await save(write);
      // Lehnt die Datenbank den Wert selbst ab, hilft kein weiterer Versuch. Sonst hielte er alles Folgende auf.
      if (error && error.code !== DUPLICATE) return { ...explain("Tagebuch", error), ...(/^2[23]/.test(error.code) && { final: "input" }) };
      // Ein anderes Gerät hat die Zeile gerade entfernt. Der nächste Versuch rechnet mit dem neuen Stand.
      if ("update" in write && data?.length === 0) return explain("Tagebuch", { code: "Zeile fehlt" });
    }
  } catch (error) {
    return explain("Tagebuch", error);
  }
  refresh();
  return { done: true, savedAt: Date.now() };
}

async function save(write: Write) {
  const entries = (await getAuthClient()).from("entries");
  if ("insert" in write) return answerInTime(Promise.resolve(entries.insert(write.insert)));
  if ("remove" in write) return answerInTime(Promise.resolve(entries.delete().eq("id", write.remove).select("id")));
  return answerInTime(Promise.resolve(entries.update(write.values).eq("id", write.update).select("id")));
}

export async function createEntry(draft: Draft): Promise<Result> {
  try {
    await requirePerson();
    const parsed = parseEntry(draft, await getFields(), new Date());
    if ("error" in parsed) return parsed;
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("entries").insert(parsed.entry)));
    if (error?.code === DUPLICATE) return await update(parsed.entry);
    if (error) return explain("Tagebuch", error);
  } catch (error) {
    return explain("Tagebuch", error);
  }
  refresh();
  return { done: true };
}

/**
 * Ergebnis des Timers. Er sendet auch von selbst, deshalb gelten zwei Regeln mehr als beim Formular:
 * Einen vorhandenen Eintrag ändert er nie, und er schreibt nur in das Konto, in dem die Übung begann.
 */
export async function saveExercise(owner: string, draft: Draft): Promise<Result> {
  try {
    if ((await requirePerson()).id !== owner) return { error: "Hier ist inzwischen ein anderes Konto angemeldet. Die Minuten wurden nicht gespeichert." };
    const now = new Date();
    const parsed = parseEntry(draft, [], now);
    if ("error" in parsed) return parsed;
    // Geht die Uhr des Geräts vor, läge der Beginn in der Zukunft.
    const occurred_at = parsed.entry.occurred_at > now.toISOString() ? now.toISOString() : parsed.entry.occurred_at;
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("entries").insert({ ...parsed.entry, occurred_at })));
    if (error && error.code !== DUPLICATE) return explain("Tagebuch", error);
  } catch (error) {
    return explain("Tagebuch", error);
  }
  refresh();
  return { done: true };
}

export async function changeEntry(draft: Draft): Promise<Result> {
  try {
    await requirePerson();
    const parsed = parseEntry(draft, await getFields(), new Date());
    if ("error" in parsed) return parsed;
    const result = await update(parsed.entry);
    if ("error" in result) return result;
  } catch (error) {
    return explain("Tagebuch", error);
  }
  revalidatePath("/tagebuch");
  redirect("/tagebuch");
}

async function update({ id, ...values }: { id: string }): Promise<Result> {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(supabase.from("entries").update(values).eq("id", id).select("id")));
  if (error) return explain("Tagebuch", error);
  if (data.length === 0) return { error: GONE };
  refresh();
  return { done: true };
}

export async function deleteEntry(id: string): Promise<Result> {
  try {
    await requirePerson();
    if (!isId(id)) return { error: GONE };
    const supabase = await getAuthClient();
    // Ist der Eintrag schon weg, etwa nach doppeltem Senden, ist das Ziel auch erreicht.
    const { error } = await answerInTime(Promise.resolve(supabase.from("entries").delete().eq("id", id).select("id")));
    if (error) return explain("Tagebuch", error);
  } catch (error) {
    return explain("Tagebuch", error);
  }
  revalidatePath("/tagebuch");
  redirect("/tagebuch");
}

export async function addField(input: Pick<Field, "id" | "name" | "type">): Promise<Result> {
  try {
    await requirePerson();
    const parsed = parseField(input);
    if ("error" in parsed) return parsed;
    const active = (await getFields()).filter(({ archived }) => !archived);
    const known = active.find(({ id }) => id === parsed.field.id);
    if (known) {
      // Die Antwort auf den ersten Versuch ging verloren. Seitdem kann sich die Eingabe geändert haben.
      refresh();
      const same = known.name === parsed.field.name && known.type === parsed.field.type;
      return same ? { done: true } : { error: `„${known.name}“ wurde schon angelegt. Soll das neue Feld dazukommen, tippe noch einmal auf „Feld anlegen“.` };
    }
    if (active.length >= MAX_FIELDS) return { error: `Mehr als ${MAX_FIELDS} eigene Felder gehen nicht. Entferne zuerst eines.` };
    if (active.some(({ name }) => name.toLowerCase() === parsed.field.name.toLowerCase())) return { error: "Ein Feld mit diesem Namen gibt es schon." };
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("entry_fields").insert(parsed.field)));
    if (error) return explain("Tagebuch", error);
  } catch (error) {
    return explain("Tagebuch", error);
  }
  refresh();
  return { done: true };
}

/** Entfernt das Feld aus dem Formular. In alten Einträgen bleibt der Wert mit seinem Namen stehen. */
export async function removeField(id: string): Promise<Result> {
  try {
    await requirePerson();
    if (!isId(id)) return { error: "Das Feld gibt es nicht mehr." };
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("entry_fields").update({ archived_at: new Date().toISOString() }).eq("id", id).select("id")));
    if (error) return explain("Tagebuch", error);
  } catch (error) {
    return explain("Tagebuch", error);
  }
  refresh();
  return { done: true };
}
