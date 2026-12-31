import { getGarmin } from "../garmin/verbindung";
import { getOverview } from "../konto/uebersicht";
import { getWatch } from "../konto/uhr";
import { ButtonLink, Empty, List, Row } from "../ui/bausteine";

/** Zeigt, ob der Kurzbefehl oder Garmin arbeitet. Alle Übertragungen stehen unter „Konto“. */
export async function LastTransfer() {
  // Ist Garmin gestört, zählt nur der Kurzbefehl.
  const [{ transfers: [last] }, garmin] = await Promise.all([getOverview(), getGarmin().catch(() => undefined)]);
  if (garmin) {
    return (
      <List>
        <Row name="Garmin ist verbunden" detail={garmin.fetched ? `Zuletzt geholt am ${garmin.fetched}` : "Noch nicht alles geholt"} badge={{ icon: garmin.problem ? "warning" : "sync", color: garmin.problem ? "#b25e00" : "#1a7f44" }} />
        {last && <Transfer {...last} />}
      </List>
    );
  }
  // Ist die Uhr nicht zu laden, reicht der allgemeine Hinweis.
  if (!last && (await getWatch().catch(() => undefined)) === "garmin") {
    return (
      <Empty icon="sync" title="Garmin ist noch nicht verbunden" action={<ButtonLink look="primary" href="/tagebuch">Zum Tagebuch</ButtonLink>}>
        Bis dahin kannst du unter „Einträge“, „Ernährung“ und „Training“ schon loslegen.
      </Empty>
    );
  }
  if (!last) {
    return (
      <Empty icon="sync" title="Noch nichts angekommen" action={<ButtonLink look="primary" href="/konto">Schlüssel erstellen</ButtonLink>}>
        Der Kurzbefehl auf dem iPhone schickt deine Werte. Dafür braucht er einen Schlüssel aus deinem Konto.
      </Empty>
    );
  }
  return <List><Transfer {...last} /></List>;
}

function Transfer({ received, accepted, rejected }: { received: string; accepted: number; rejected: number }) {
  const amount = `${accepted} ${accepted === 1 ? "Wert" : "Werte"}${rejected > 0 ? `, ${rejected} abgelehnt` : ""}`;
  return <Row name="Zuletzt angekommen" detail={received} value={amount} badge={{ icon: rejected > 0 ? "warning" : "sync", color: rejected > 0 ? "#b25e00" : "#1a7f44" }} />;
}
