import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { CONSENT_VERSION, isConsentRequired } from "./einwilligung";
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
  return claims ? { id: claims.sub, email: claims.email ?? "", consent: !isConsentRequired() || claims.app_metadata?.consent === CONSENT_VERSION } : null;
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
