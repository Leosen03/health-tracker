"use server";

import { refresh } from "next/cache";
import { explain } from "../konto/fehler";
import { getAuthClient, requirePerson } from "../konto/sitzung";
import { answerInTime } from "../konto/supabase";
import { getDay, getFields } from "./daten";
import { type Input, type Write, changes, parseInput } from "./eingabe";
import { type Draft, type Field, MAX_FIELDS, isId, parseEntry, parseField } from "./eintrag";

/** So meldet Postgres eine Kennung, die es schon gibt: Dieselbe Eingabe kam ein zweites Mal. */
const DUPLICATE = "23505";
/** So meldet Postgres Werte, die eine Regel der Tabelle verletzen, etwa eine Zeile ohne jede Angabe. */
const REFUSED = "23514";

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
    let failed = await write(parsed.input);
    // Zwei Geräte haben zugleich aus derselben Zeile das Vorletzte entfernt. Mit dem neuen Stand gerechnet geht es.
    if (failed && "code" in failed && failed.changed && failed.code === REFUSED) failed = await write(parsed.input);
    if (failed && "code" in failed) {
      const { error } = explain("Tagebuch", failed);
      // Lehnt die Datenbank den Wert selbst ab, hilft kein weiterer Versuch. Sonst hielte er alles Folgende auf.
      return /^2[23]/.test(failed.code) ? { error: "Das lässt sich so nicht speichern.", final: "input" } : { error };
    }
    if (failed) return { ...failed, final: "input" };
  } catch (error) {
    return explain("Tagebuch", error);
  }
  refresh();
  return { done: true, savedAt: Date.now() };
}

/** Rechnet mit dem Stand der Datenbank und schreibt das Ergebnis. Gibt zurück, was dagegen sprach. */
async function write(input: Input): Promise<{ code: string; /** Es ging um eine vorhandene Zeile. */ changed: boolean } | { error: string } | undefined> {
  const writes = changes(await getDay(input.day), input, Date.now());
  if ("error" in writes) return writes;
  for (const one of writes) {
    const changed = "update" in one;
    const { data, error } = await save(one);
    if (error && error.code !== DUPLICATE) return { code: error.code, changed };
    // Ein anderes Gerät hat die Zeile gerade entfernt. Der nächste Versuch rechnet mit dem neuen Stand.
    if (changed && data?.length === 0) return { code: "Zeile fehlt", changed };
  }
}

async function save(write: Write) {
  const entries = (await getAuthClient()).from("entries");
  if ("insert" in write) return answerInTime(Promise.resolve(entries.insert(write.insert)));
  if ("remove" in write) return answerInTime(Promise.resolve(entries.delete().eq("id", write.remove).select("id")));
  return answerInTime(Promise.resolve(entries.update(write.values).eq("id", write.update).select("id")));
}

/**
 * Ergebnis des Timers. Er sendet auch von selbst, deshalb gelten zwei Regeln:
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
