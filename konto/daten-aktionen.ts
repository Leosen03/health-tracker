"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DELETED_COOKIE, ENDED_COOKIE, ENDED_MAX_AGE } from "./geloescht";
import { isConsentRequired } from "./einwilligung";
import { explain } from "./fehler";
import { getAuthClient, requirePerson } from "./sitzung";
import { answerInTime } from "./supabase";
import { markConsent } from "./verwaltung";

/** Löscht alle Daten der angemeldeten Person. Das Wort prüft der Server, so wirkt kein versehentlicher Tipp. */
export async function deleteData(form: FormData): Promise<{ error: string } | { done: true }> {
  try {
    const { id, marked } = await requirePerson({ withoutConsent: true });
    const word = form.get("word");
    if (typeof word !== "string" || word.normalize("NFC").trim().toLowerCase() !== "löschen") return { error: "Tippe zur Bestätigung das Wort „löschen“ ein." };
    const supabase = await getAuthClient();
    // Zuerst: Scheitert danach das Löschen, ist wirklich noch alles da, und die App fragt nur noch einmal nach der Einwilligung.
    const ends = marked || isConsentRequired();
    if (ends) await markConsent(id, null);
    const { error } = await supabase.rpc("delete_my_data");
    if (error) return explain("Löschen", error);
    // Damit fragt dieses Gerät sofort nach der Einwilligung, andere spätestens nach einer Stunde. Gelöscht ist schon, eine Störung hier ändert daran nichts.
    if (ends) await answerInTime(supabase.auth.refreshSession()).catch((error) => explain("Neue Anmeldung", error));
  } catch (error) {
    return explain("Löschen", error);
  }
  revalidatePath("/konto");
  return { done: true };
}

/** Löscht das Konto samt Anmeldung und allen Daten. Das Passwort schützt vor jemandem, der nur das entsperrte Gerät in der Hand hat. */
export async function deleteAccount(form: FormData): Promise<{ error: string }> {
  try {
    const { id, email } = await requirePerson({ withoutConsent: true });
    // In einem anderen Fenster kann sich jemand anderes angemeldet haben. Gelöscht wird nur das Konto, das auf der Seite stand.
    if (form.get("username") !== email) return { error: "Hier ist inzwischen ein anderes Konto angemeldet. Lade die Seite neu." };
    const password = form.get("password");
    const supabase = await getAuthClient();
    const { error: refused } = await answerInTime(supabase.auth.signInWithPassword({ email, password: typeof password === "string" ? password : "" }));
    if (refused?.code === "invalid_credentials" || refused?.code === "validation_failed") return { error: "Das Passwort stimmt nicht." };
    if (refused?.status === 429) return { error: "Zu viele Versuche. Warte ein paar Minuten." };
    if (refused) return explain("Konto löschen", refused);
    // Ein einziger Schritt in der Datenbank: Scheitert er, ist noch alles da.
    const { error } = await supabase.rpc("delete_my_account");
    if (error?.code) return explain("Konto löschen", error);
    if (error) {
      explain("Konto löschen", error);
      return { error: "Es kam keine Antwort. Versuch es noch einmal. Kommst du dabei zur Anmeldung oder gilt dein Passwort nicht mehr, ist dein Konto schon gelöscht." };
    }
    // Abmelden ginge nur über die Anmeldung bei Supabase, und die kennt das Konto nicht mehr.
    const store = await cookies();
    for (const { name } of store.getAll()) if (name.startsWith("sb-")) store.delete(name);
    // Sagt der Anmeldeseite, dass es geklappt hat und wessen Reste sie auf diesem Gerät entfernen soll.
    store.set(DELETED_COOKIE, id, { path: "/anmelden", maxAge: 60, httpOnly: true, sameSite: "lax" });
    store.set(ENDED_COOKIE, id, { path: "/", maxAge: ENDED_MAX_AGE, httpOnly: true, sameSite: "lax" });
  } catch (error) {
    return explain("Konto löschen", error);
  }
  redirect("/anmelden");
}
