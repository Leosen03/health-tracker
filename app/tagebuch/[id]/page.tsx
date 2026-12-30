import { notFound, redirect } from "next/navigation";
import { requirePerson } from "../../../konto/sitzung";
import { getEntry } from "../../../tagebuch/daten";
import { isId } from "../../../tagebuch/eintrag";
import { dayOf } from "../../../tagebuch/tag";

/** Früher hatte jeder Eintrag seine eigene Seite. Solche Adressen führen zu seinem Tag. */
export default async function EntryPage({ params }: PageProps<"/tagebuch/[id]">) {
  await requirePerson();
  const { id } = await params;
  const entry = isId(id) && (await getEntry(id));
  if (!entry) notFound();
  redirect(`/tagebuch?tag=${dayOf(entry)}`);
}
