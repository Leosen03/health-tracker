import { openPicture } from "../../../freunde/bild-lesen";
import { unlockAll } from "../../../gewicht/schloss";
import { explain } from "../../../konto/fehler";
import { getAuthClient, requirePerson } from "../../../konto/sitzung";

const HEADERS = { "cache-control": "private, no-store" };

/** Alle eigenen Daten als Datei. Welche das sind, entscheidet die Datenbank anhand der Anmeldung. */
export async function GET() {
  // Zurück zur Seite, denn als App auf dem Home-Bildschirm gibt es keinen Zurück-Knopf.
  let back = "/konto?download=fehler#daten";
  try {
    const { email, consent } = await requirePerson({ withoutConsent: true });
    if (!consent) back = "/einwilligung?download=fehler#download";
    const supabase = await getAuthClient();
    const { data, error } = await supabase.rpc("export_my_data");
    if (error) throw error;
    if (data.weight_photos) data.weight_photos = unlockAll(data.weight_photos);
    if (data.recipe_photos) data.recipe_photos = unlockAll(data.recipe_photos);
    if (data.profiles) data.profiles = data.profiles.map(openPicture);
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
    const file = new Blob([JSON.stringify({ konto: email, erstellt: new Date().toISOString(), daten: data }, null, 2)]);
    // Als Datenstrom, denn fertige Antworten begrenzt Vercel auf 4,5 MB.
    return new Response(file.stream(), {
      headers: { ...HEADERS, "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="health-tracker-${day}.json"` },
    });
  } catch (error) {
    explain("Herunterladen", error);
    return new Response(null, { status: 303, headers: { ...HEADERS, location: back } });
  }
}
