import { readRecipePhoto } from "../../../../../ernaehrung/rezept-daten";
import { explain } from "../../../../../konto/fehler";
import { requirePerson } from "../../../../../konto/sitzung";
import { isId } from "../../../../../tagebuch/eintrag";

const HEADERS = { "cache-control": "private, no-store" };

/** Das Foto eines eigenen Rezepts. Bei einem fremden kommt dieselbe Antwort wie bei einem, das es nicht gibt. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePerson();
    const { id } = await params;
    const photo = isId(id) ? await readRecipePhoto(id) : undefined;
    return photo ? new Response(photo, { headers: { ...HEADERS, "content-type": "image/jpeg" } }) : new Response(null, { status: 404, headers: HEADERS });
  } catch (error) {
    explain("Rezeptfoto", error);
    return new Response(null, { status: 503, headers: HEADERS });
  }
}
