import type { SleepSegment } from "../empfang/pruefen";
import type { Found, ImportValue } from "./rechnen";
import type { Route } from "./strecken";
import type { HealthDay } from "./stunden";

/** Werte je Anfrage. Die Firewall erlaubt 30 Anfragen in 10 Minuten, zehn Jahre brauchen so drei. */
export const PACKET = 5_000;
/** Phasen je Anfrage. Der Vertrag erlaubt 5.000, eine Nacht hat 30 bis 60. */
export const NIGHT_PACKET = 4_500;

/** Zeilen je Anfrage bei den übrigen Messwerten, eine Zeile ist eine Stunde oder ein ganzer Tag. Dazu höchstens so viele Zeichen, denn die Adresse nimmt eine Million. */
export const HEALTH_PACKET = 20_000;
const HEALTH_LENGTH = 900_000;

export type Packet = { values: ImportValue[] } | { health: HealthDay[] } | { segments: SleepSegment[] } | { routes: Route[] };
const rowsOf = (days: HealthDay[]) => days.reduce((sum, { hours }) => sum + hours.length, 0);
export const sizeOf = (packet: Packet) => ("health" in packet ? rowsOf(packet.health) : ("values" in packet ? packet.values : "segments" in packet ? packet.segments : packet.routes).length);

/** Läufe je Anfrage. Ein Lauf hat mit Puls höchstens etwa 10 KB, das Paket bleibt damit unter der Grenze der Anfrage. */
export const ROUTE_PACKET = 80;

/** Erst die Tageswerte, dann die Phasen, die übrigen Messwerte und zuletzt die Läufe. Auch ein Tag eines Messwerts wird nie geteilt. Eine Nacht steht immer ganz in einem Paket, sonst bliebe nach einem Abbruch eine halbe zurück. */
export function packetsOf({ values, nights, routes, health }: Pick<Found, "values" | "nights"> & { routes: Route[]; health: HealthDay[] }): Packet[] {
  const packets: Packet[] = [];
  for (let start = 0; start < values.length; start += PACKET) packets.push({ values: values.slice(start, start + PACKET) });
  let segments: SleepSegment[] = [];
  for (const night of nights) {
    if (segments.length && segments.length + night.segments.length > NIGHT_PACKET) {
      packets.push({ segments });
      segments = [];
    }
    segments = [...segments, ...night.segments];
  }
  if (segments.length) packets.push({ segments });
  let [days, rows, length]: [HealthDay[], number, number] = [[], 0, 0];
  for (const day of health) {
    const size = JSON.stringify(day).length + 1;
    if (rows + day.hours.length > HEALTH_PACKET || length + size > HEALTH_LENGTH) {
      packets.push({ health: days });
      [days, rows, length] = [[], 0, 0];
    }
    days.push(day);
    rows += day.hours.length;
    length += size;
  }
  if (days.length) packets.push({ health: days });
  // Läufe eines Tages bleiben zusammen, sonst bekäme ein eingetragener Lauf die Strecke eines anderen vom selben Tag.
  for (const day of Map.groupBy(routes, ({ startedAt }) => startedAt.slice(0, 10)).values()) {
    const last = packets.at(-1);
    if (last && "routes" in last && last.routes.length + day.length <= ROUTE_PACKET) last.routes.push(...day);
    else packets.push({ routes: [...day] });
  }
  return packets;
}
