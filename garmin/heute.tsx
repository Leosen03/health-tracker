import "server-only";
import { explain } from "../konto/fehler";
import { ButtonLink, Notice } from "../ui/bausteine";
import { FetchGarmin } from "./nachladen";
import { getGarmin } from "./verbindung";

/** Auf „Heute“: holt Neues, wenn der letzte Versuch lange genug her ist, und meldet einen abgelaufenen Schlüssel. */
export async function GarminToday() {
  const connection = await getGarmin().catch((error: unknown) => void explain("Garmin", error));
  if (!connection) return null;
  return (
    <>
      {connection.problem === "key" && <Notice tone="low"><p>Garmin nimmt deinen Schlüssel nicht mehr an. Neue Werte kommen erst mit einem neuen.</p><ButtonLink href="/konto">Zum Konto</ButtonLink></Notice>}
      {connection.problem === "unreadable" && <Notice tone="low"><p>Die App kann deinen Garmin-Schlüssel nicht mehr öffnen. Neue Werte kommen erst, wenn du ihn noch einmal einfügst.</p><ButtonLink href="/konto">Zum Konto</ButtonLink></Notice>}
      {connection.due && <FetchGarmin key={connection.tried} />}
    </>
  );
}
