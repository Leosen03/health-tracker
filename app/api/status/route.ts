import { StorageError, findPerson } from "../../../empfang/speichern";

/** Fragt nach einem Schlüssel, den es nicht geben kann. So antwortet die Datenbank wirklich, ohne etwas über eine Person zu sagen. */
const checkDatabase = () => findPerson("status");

async function checkAuth() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new StorageError("SUPABASE_URL oder SUPABASE_PUBLISHABLE_KEY fehlt");
  const { ok, status } = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!ok) throw new StorageError(`Anmeldung antwortet mit ${status}`);
}

/**
 * Ob die App läuft, für die Überwachung (.github/workflows/status.yml). Jeder darf das fragen, deshalb steht hier
 * nur, welcher Teil fehlt. Vercel merkt sich ein „ok“ eine Minute. Das spart Abfragen, hält aber niemanden auf, der die Adresse absichtlich variiert.
 */
export async function GET() {
  const parts = { database: checkDatabase, auth: checkAuth };
  const failing = (await Promise.all(Object.entries(parts).map(async ([name, check]) => {
    try {
      await check();
      return [];
    } catch (error) {
      console.error(`Status, ${name}:`, error instanceof StorageError ? error.message : error instanceof Error ? error.name : "unbekannter Fehler");
      return [name];
    }
  }))).flat();
  return failing.length
    ? Response.json({ status: "down", failing }, { status: 503, headers: { "cache-control": "no-store" } })
    : Response.json({ status: "ok", failing }, { headers: { "cache-control": "public, max-age=0, s-maxage=60" } });
}
