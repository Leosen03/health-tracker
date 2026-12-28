"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { callDatabase } from "../empfang/speichern";
import { hashCode, newCode, readCode } from "./code";
import { CONSENT_VERSION } from "./einwilligung";
import { FAILED, explain } from "./fehler";
import { getAuthClient, requirePerson } from "./sitzung";
import { answerInTime } from "./supabase";
import { createAccount, markConsent } from "./verwaltung";
import { isRegistrationOpen } from "./zugang";

type Problem = { error: string; field?: "code" | "email" | "password"; signIn?: true };

const CLOSED = "Die Registrierung ist noch nicht geöffnet.";
const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const refusals: Record<"exists" | "bad_email" | "bad_password" | "refused", Problem> = {
  exists: { error: "Mit dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich damit an.", field: "email", signIn: true },
  bad_email: { error: "Diese E-Mail-Adresse wird nicht angenommen. Prüfe die Schreibweise.", field: "email" },
  bad_password: { error: "Dieses Passwort ist zu leicht zu erraten. Nimm ein anderes.", field: "password" },
  refused: { error: FAILED },
};

/** Löst den Code ein, legt das Konto an und meldet es an. Danach fragt /einwilligung nach Alter und Zustimmung. */
export async function register(form: FormData): Promise<Problem> {
  if (!isRegistrationOpen()) return { error: CLOSED };
  const code = readCode(text(form, "code"));
  const email = text(form, "email").trim();
  const password = text(form, "password");
  // Vor dem Einlösen, damit ein Tippfehler keinen Code kostet.
  if (!code) return { error: "Ein Code hat 20 Zeichen. Prüfe, ob er vollständig ist.", field: "code" };
  if (!/^\S+@\S+\.\S+$/.test(email)) return refusals.bad_email;
  if (password.length < 16) return { error: "Das Passwort braucht mindestens 16 Zeichen.", field: "password" };
  if (Buffer.byteLength(password) > 72) return { error: "Das Passwort ist zu lang. Mehr als 72 Zeichen gehen nicht.", field: "password" };

  const hash = hashCode(code);
  try {
    const redeemed = await callDatabase<"ok" | "invalid" | "full">("redeem_invite_code", { p_code_hash: hash });
    if (redeemed === "full") return { error: "Gerade ist kein Platz für ein weiteres Konto frei. Dein Code bleibt gültig." };
    if (redeemed !== "ok") return { error: "Dieser Code gilt nicht oder nicht mehr. Hast du dich damit schon registriert? Dann melde dich an.", field: "code", signIn: true };

    const result = await createAccount(email, password);
    if (result !== "created" && result !== "unclear") {
      await callDatabase("release_invite_code", { p_code_hash: hash });
      return refusals[result];
    }
    const { error } = await answerInTime((await getAuthClient()).auth.signInWithPassword({ email, password }));
    if (error && result === "unclear") {
      // Die Anmeldung kennt diese Angaben nicht, das Konto ist also nicht entstanden. Bei jeder anderen Antwort bliebe es offen, dann gilt der Code als benutzt.
      if (error.code === "invalid_credentials") await callDatabase("release_invite_code", { p_code_hash: hash });
      return explain("Registrierung", error);
    }
    if (error) {
      explain("Registrierung", error);
      return { error: "Dein Konto ist angelegt, nur das Anmelden hat nicht geklappt. Melde dich jetzt an.", signIn: true };
    }
  } catch (error) {
    explain("Registrierung", error);
    return { error: "Das hat nicht geklappt. Versuch zuerst, dich anzumelden. Geht das nicht, registriere dich noch einmal.", signIn: true };
  }
  redirect("/einwilligung");
}

/** Speichert die Zustimmung zu genau dem Text, der auf der Seite stand. Doppelt gesendet ändert sich nichts, es gilt der erste Zeitpunkt. */
export async function giveConsent(form: FormData): Promise<{ error: string }> {
  try {
    const { id } = await requirePerson({ withoutConsent: true });
    if (form.get("version") !== CONSENT_VERSION) return { error: "Der Text hat sich geändert. Lade die Seite neu und lies ihn noch einmal." };
    if (form.get("age") !== "on" || form.get("consent") !== "on") return { error: "Ohne beide Häkchen geht es nicht weiter." };
    const supabase = await getAuthClient();
    const { error } = await answerInTime(Promise.resolve(supabase.from("consents").insert({ version: CONSENT_VERSION })));
    if (error && error.code !== "23505") return explain("Einwilligung", error);
    await markConsent(id, CONSENT_VERSION);
    // Erst die erneuerte Anmeldung enthält den Vermerk.
    const refreshed = await answerInTime(supabase.auth.refreshSession());
    if (refreshed.error) return explain("Einwilligung", refreshed.error);
  } catch (error) {
    return explain("Einwilligung", error);
  }
  redirect("/");
}

/** Der Code geht nur in dieser einen Antwort an den Browser. Gespeichert wird allein die Prüfsumme. */
export async function createInvite(): Promise<{ error: string } | { code: string; hash: string }> {
  const code = newCode();
  const hash = hashCode(readCode(code)!);
  try {
    await requirePerson();
    if (!isRegistrationOpen()) return { error: CLOSED };
    const { error } = await answerInTime(Promise.resolve((await getAuthClient()).from("invite_codes").insert({ code_hash: hash })));
    if (error?.code === "42501") return { error: "Einladen können nur Leandro und Justin." };
    if (error?.code === "23514") return { error: "Mehr als fünf offene Codes gehen nicht. Ziehe einen zurück oder warte, bis einer abläuft." };
    if (error) return explain("Einladung", error);
  } catch (error) {
    return explain("Einladung", error);
  }
  refresh();
  return { code, hash };
}

/** Zieht einen eigenen, noch offenen Code zurück. */
export async function revokeInvite(form: FormData): Promise<{ error: string } | { revoked: true }> {
  try {
    await requirePerson();
    const { data, error } = await answerInTime(Promise.resolve(
      (await getAuthClient()).from("invite_codes").delete().eq("code_hash", String(form.get("hash"))).is("used_at", null).select("code_hash"),
    ));
    if (error) return explain("Einladung", error);
    refresh();
    if (data.length === 0) return { error: "Diesen Code gibt es nicht mehr, oder er ist schon benutzt." };
  } catch (error) {
    return explain("Einladung", error);
  }
  return { revoked: true };
}
