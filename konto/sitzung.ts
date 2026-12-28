import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasConsent } from "./einwilligung";
import { answerInTime, createAuthClient } from "./supabase";

export async function getAuthClient() {
  const store = await cookies();
  return createAuthClient(
    (await headers()).get("host"),
    () => store.getAll(),
    (list) => {
      try {
        for (const { name, value, options } of list) store.set(name, value, options);
      } catch {
        // Beim Anzeigen einer Seite lassen sich keine Cookies setzen. Das hat proxy.ts schon erledigt.
      }
    },
  );
}

async function getPerson() {
  const supabase = await getAuthClient();
  // getClaims prüft die Echtheit des Tokens, getSession täte das nicht. Bei einer Störung erscheint app/error.tsx.
  const claims = (await answerInTime(supabase.auth.getClaims())).data?.claims;
  if (!claims) return null;
  // `marked`: In der Anmeldung steht irgendein Vermerk, auch ein veralteter.
  return { id: claims.sub, email: claims.email ?? "", consent: hasConsent(claims.app_metadata), marked: Boolean(claims.app_metadata?.consent) };
}

/**
 * Für jede Seite mit persönlichen Daten: Ohne Anmeldung geht es zu /anmelden, ohne aktuelle Einwilligung zu /einwilligung.
 * Mit `withoutConsent` nur für das, was auch ohne sie gehen muss: zustimmen, Daten herunterladen und löschen.
 */
export async function requirePerson({ withoutConsent = false } = {}) {
  const person = (await getPerson()) ?? redirect("/anmelden");
  if (!person.consent && !withoutConsent) redirect("/einwilligung");
  return person;
}

/** Für die Anmeldeseite: Wer schon angemeldet ist, kommt zu „Heute“. */
export async function requireSignedOut() {
  if (await getPerson()) redirect("/");
}
