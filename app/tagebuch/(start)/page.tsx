import type { Metadata } from "next";
import Form from "next/form";
import { localDay } from "../../../diagramme/zeitraum";
import { shiftDay } from "../../../heute/rechnen";
import { requirePerson } from "../../../konto/sitzung";
import { typicalTimes } from "../../../schlaf/phasen";
import { getPhaseNights } from "../../../schlaf/werte";
import { getDay, getDays, getFields } from "../../../tagebuch/daten";
import { LOOK_BACK } from "../../../tagebuch/koffein";
import { DayList, longDay } from "../../../tagebuch/liste";
import { Diary } from "../../../tagebuch/offen";
import styles from "../../../tagebuch/seite.module.css";
import { isDay } from "../../../tagebuch/zeit";
import { Actions, Button, ButtonLink, Page, Section } from "../../../ui/bausteine";

export const metadata: Metadata = { title: "Tagebuch – Health Tracker" };

const back = { href: "/tagebuch", name: "Tagebuch" };

/** Die Mitte der üblichen Einschlafzeiten in Minuten ab Mitternacht. Fehlt der Schlaf, bleibt das Tagebuch trotzdem benutzbar. */
async function getBedtime(): Promise<number | null> {
  try {
    const usual = typicalTimes([...(await getPhaseNights()).values()]);
    // from und to zählen ab 18 Uhr.
    return usual && (Math.round((usual.from + usual.to) / 2) + 18 * 60) % (24 * 60);
  } catch (error) {
    console.error("Schlafenszeit nicht lesbar", error instanceof Error ? error.message : "");
    return null;
  }
}

export default async function DiaryPage({ searchParams }: PageProps<"/tagebuch">) {
  const { id: owner } = await requirePerson();
  const { tag, vor } = await searchParams;
  // Vor dem Lesen, sonst hielte die Seite etwas für bekannt, das erst danach gespeichert wurde.
  const now = new Date();
  const first = localDay(now, "Europe/Berlin");
  // Weiter östlich hat der nächste Tag vielleicht schon begonnen.
  const latest = localDay(now, "Pacific/Kiritimati");
  const lists = { owner, now: now.getTime(), first };

  if (isDay(tag) && tag <= latest) {
    const [fields, rows] = await Promise.all([getFields(), getDay(tag)]);
    return <Page title={longDay(tag, first)} back={back}><Diary key={owner} {...lists} rows={rows} fields={fields} fixed={tag} /></Page>;
  }

  const before = isDay(vor) ? vor : undefined;
  const [fields, { rows, older }] = await Promise.all([getFields(), getDays(before)]);
  const next = older && <nav className={styles.pages} aria-label="Weitere Einträge"><ButtonLink href={`/tagebuch?vor=${older}`}>Ältere Einträge</ButtonLink></nav>;
  if (before) {
    return (
      <Page title="Frühere Einträge" back={back}>
        <Section title={`Vor dem ${longDay(before, first).split(", ")[1]}`}>
          {rows.length > 0 ? <DayList rows={rows} fields={fields} today={before} /> : <p className={styles.none}>Davor steht nichts.</p>}
          {next}
        </Section>
      </Page>
    );
  }

  const hadCaffeine = rows.some(({ caffeine_mg, occurred_at }) => caffeine_mg && Date.parse(occurred_at) >= now.getTime() - LOOK_BACK);
  return (
    <Page tab="/tagebuch" intro="Jeder Tag ist ein Tropfen: Farbe für Stimmung, Größe für Energie, Wellen für Stress. Nichts ist Pflicht, und alles speichert von selbst.">
      {/* Meldet sich in einem anderen Tab jemand anderes an, bleibt vom Getippten nichts stehen. */}
      <Diary key={owner} {...lists} rows={rows} fields={fields} bedtime={hadCaffeine ? await getBedtime() : undefined}>
        {next}
        <Form action="/tagebuch" className={`${styles.card} ${styles.other}`}>
          <label htmlFor="tag">Anderen Tag öffnen</label>
          <input id="tag" name="tag" type="date" required min="2000-01-02" max={latest} defaultValue={shiftDay(first, -1)} />
          <Button type="submit">Öffnen</Button>
        </Form>
        <Actions>
          <ButtonLink href="/tagebuch/felder">Eigene Felder</ButtonLink>
          <ButtonLink href="/konto">Zum Konto</ButtonLink>
        </Actions>
      </Diary>
    </Page>
  );
}
