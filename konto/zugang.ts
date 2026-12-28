import "server-only";
import { getAuthClient } from "./sitzung";
import { AuthUnavailable, answerInTime } from "./supabase";

/** Bis zur Freischaltung (6.17) entsteht kein fremdes Konto: ohne diese Angabe auf dem Server weder Codes noch Registrierung. */
export const isRegistrationOpen = () => process.env.REGISTRIERUNG === "offen";

/** Einladen dürfen nur Leandro und Justin. Wer das ist, steht allein in der Datenbank, und sie prüft es beim Erstellen selbst noch einmal. */
export async function mayInvite() {
  if (!isRegistrationOpen()) return false;
  // Ohne Antwort fehlt nur der Weg zum Einladen, die Seite drumherum soll trotzdem erscheinen.
  const { data, error } = await answerInTime(Promise.resolve((await getAuthClient()).rpc("may_invite"))).catch((error: unknown) => {
    if (!(error instanceof AuthUnavailable)) throw error;
    return { data: null, error: { code: error.name } };
  });
  if (error) console.error("Einladen:", error.code || "keine Antwort");
  return data === true;
}

export type Invite = { hash: string; created: string; expires: string };

const time = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
const format = (value: string) => `${time.format(new Date(value))} Uhr`;

/** Eigene Codes, die noch gelten. */
export async function getInvites(): Promise<Invite[]> {
  const supabase = await getAuthClient();
  const { data, error } = await answerInTime(Promise.resolve(
    supabase.from("invite_codes").select("code_hash, created_at, expires_at").is("used_at", null).gte("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
  ));
  if (error) throw new Error(`Einladungscodes nicht lesbar: ${error.code}`);
  return data.map((row) => ({ hash: row.code_hash, created: format(row.created_at), expires: format(row.expires_at) }));
}
