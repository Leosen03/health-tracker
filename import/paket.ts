import type { SleepSegment } from "../empfang/pruefen";
import type { Found, ImportValue } from "./rechnen";
import type { Route } from "./strecken";

/** Werte je Anfrage. Die Firewall erlaubt 30 Anfragen in 10 Minuten, zehn Jahre brauchen so etwa acht. */
export const PACKET = 2_000;
/** Phasen je Anfrage. Der Vertrag erlaubt 5.000, eine Nacht hat 30 bis 60. */
export const NIGHT_PACKET = 4_500;

export type Packet = { values: ImportValue[] } | { segments: SleepSegment[] } | { routes: Route[] };
export const sizeOf = (packet: Packet) => ("values" in packet ? packet.values : "segments" in packet ? packet.segments : packet.routes).length;

/** Läufe je Anfrage. Ein Lauf hat mit Puls höchstens etwa 10 KB, das Paket bleibt damit unter der Grenze der Anfrage. */
export const ROUTE_PACKET = 80;

/** Erst die Tageswerte, dann die Phasen, zuletzt die Läufe. Eine Nacht steht immer ganz in einem Paket, sonst bliebe nach einem Abbruch eine halbe zurück. */
export function packetsOf({ values, nights, routes }: Pick<Found, "values" | "nights"> & { routes: Route[] }): Packet[] {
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
  // Läufe eines Tages bleiben zusammen, sonst bekäme ein eingetragener Lauf die Strecke eines anderen vom selben Tag.
  for (const day of Map.groupBy(routes, ({ startedAt }) => startedAt.slice(0, 10)).values()) {
    const last = packets.at(-1);
    if (last && "routes" in last && last.routes.length + day.length <= ROUTE_PACKET) last.routes.push(...day);
    else packets.push({ routes: [...day] });
  }
  return packets;
}
