// Bricht den Build ab, falls diese Datei je in den Browser gelangen würde.
import "server-only";
import { StorageError } from "../empfang/speichern";

/**
 * Die Verwaltung der Anmeldung bei Supabase, mit dem Schlüssel des Servers. Sie kann jedes Konto anlegen und ändern.
 * Deshalb gibt es hier nur, was die App braucht, und wer aufruft, hat vorher Code oder Anmeldung geprüft.
 */
function callAdmin(path: string, method: "POST" | "PUT", body: object) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new StorageError("SUPABASE_URL oder SUPABASE_SECRET_KEY fehlt");
  return fetch(`${url}/auth/v1/admin/${path}`, {
    method,
    headers: { apikey: key, "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
}

/**
 * Legt ein Konto an, obwohl Registrierungen bei Supabase gesperrt sind. `unclear`: Es kam keine eindeutige Antwort,
 * das Konto kann also trotzdem entstanden sein. Die Adresse gilt sofort als bestätigt, weil wir keine Mails verschicken.
 */
export async function createAccount(email: string, password: string): Promise<"created" | "exists" | "bad_email" | "bad_password" | "refused" | "unclear"> {
  const answer = await callAdmin("users", "POST", { email, password, email_confirm: true }).catch((error) => {
    if (error instanceof StorageError) throw error;
    return null;
  });
  if (answer?.ok) return "created";
  if (!answer || answer.status >= 500) return "unclear";
  const { error_code: code } = (await answer.json().catch(() => ({}))) as { error_code?: string };
  if (code === "email_exists" || code === "user_already_exists") return "exists";
  if (code === "weak_password") return "bad_password";
  if (code === "email_address_invalid" || code === "validation_failed") return "bad_email";
  console.error("Registrierung:", code ?? "ohne Grund", answer.status);
  return "refused";
}

/** Vermerkt die Fassung der Einwilligung in der Anmeldung, oder entfernt sie mit null. Ändern kann das nur der Server, die Person selbst nicht. */
export async function markConsent(person: string, version: string | null) {
  const answer = await callAdmin(`users/${person}`, "PUT", { app_metadata: { consent: version } });
  if (!answer.ok) throw new StorageError(`Supabase vermerkt die Einwilligung nicht: ${answer.status}`);
}
