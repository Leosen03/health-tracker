import { getCircle } from "../../../../freunde/daten";
import { explain } from "../../../../konto/fehler";
import { requirePerson } from "../../../../konto/sitzung";

/** Für den Punkt am Symbol: nur wie viele Anfragen und Einladungen auf eine Antwort warten, keine Namen. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    await requirePerson();
    const { incoming, invitations } = await getCircle();
    return Response.json({ open: incoming.length + invitations.length }, { headers });
  } catch (error) {
    explain("Offene Anfragen", error); // Protokolliert den Fehler und gibt Weiterleitungen weiter.
    return Response.json(null, { status: 503, headers });
  }
}
