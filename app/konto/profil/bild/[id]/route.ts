import { readPicture } from "../../../../../freunde/bild-lesen";
import { explain } from "../../../../../konto/fehler";
import { requirePerson } from "../../../../../konto/sitzung";
import { isId } from "../../../../../tagebuch/eintrag";

const HEADERS = { "cache-control": "private, no-store" };

/** Ein Profilbild. Ohne Erlaubnis kommt dieselbe Antwort wie bei einem Bild, das es nicht gibt. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePerson();
    const { id } = await params;
    const picture = isId(id) ? await readPicture(id) : undefined;
    return picture ? new Response(picture, { headers: { ...HEADERS, "content-type": "image/jpeg" } }) : new Response(null, { status: 404, headers: HEADERS });
  } catch (error) {
    explain("Profilbild", error);
    return new Response(null, { status: 503, headers: HEADERS });
  }
}
