/** Liest einen Export aus Apple Health Stück für Stück. Läuft nur im Browser, die Datei verlässt das Gerät nicht. */
import { BEATS, pulseOf } from "../training/puls";
import { type Found, attribute, collect, isWatchName, toTime } from "./rechnen";
import { type HealthDay, collectHours } from "./stunden";
import { type Pause, type Route, routeOf, withoutDoubles } from "./strecken";

/** Fehler mit selbst geschriebenem Text für die Seite. */
export class ImportError extends Error {}

const FOREIGN = "Das ist kein Export aus Apple Health.";
const INCOMPLETE = "Die Datei ist unvollständig. Übertrage sie noch einmal vom iPhone.";
const DAMAGED = "Die Datei ist beschädigt. Übertrage sie noch einmal vom iPhone.";

/** Weiter vorne als hier steht der Anfang der Daten in jedem echten Export. */
const EARLY = 1_000_000;
/** Ein Marathon braucht etwa 5 MB. Was viel größer ist, war kein Lauf. */
const LARGEST_ROUTE = 50_000_000;

/** `onProgress` bekommt den gelesenen Anteil von 0 bis 1. */
export async function readExport(file: Blob, onProgress: (share: number) => void = () => {}): Promise<Found & Routes & Health> {
  if (!file.size) throw new ImportError("Die Datei ist leer.");
  try {
    const zipped = (await view(file, 0, 4)).getUint32(0) === 0x504b0304;
    const source: Source = zipped ? await unzip(file) : { packed: file };
    const { runs, beats, ...found } = await readRecords(source, onProgress);
    if (!found.values.length && !found.health.length) throw new ImportError("In der Datei stehen keine Werte, die die App kennt.");
    return { ...found, ...(await readRoutes(file, source.routes, runs, beats)) };
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError((error as Error).name === "NotReadableError" ? "Der Browser kann die Datei nicht öffnen. Lade sie zuerst ganz auf dieses Gerät." : DAMAGED);
  }
}

type Entry = { size: number; packedSize: number; offset: number; method: number };
type Source = { packed: Blob; unpack?: boolean; size?: number; /** GPS-Dateien im Archiv, nach Dateiname. */ routes?: Map<string, Entry> };
/** `lost` zählt Läufe, zu denen der Export eine Strecke nennt, die sich nicht lesen lässt. */
export type Routes = { routes: Route[]; lost: number };
/** Die übrigen Messwerte, etwa Puls und Kalorien. */
export type Health = { health: HealthDay[] };
/** Ein Lauf aus dem Export mit den Namen seiner GPS-Dateien. Nach einer Unterbrechung sind es mehrere. */
type Run = { files: string[]; pauses: Pause[]; timeZone?: string; watch: boolean };
/** Alle Messungen des Pulses, nach Stunde sortiert abgelegt: Beginn und Wert abwechselnd. So sucht ein Lauf nicht in allen Jahren. */
type Beats = Map<number, number[]>;
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

async function readRecords({ packed, unpack, size, routes }: Source, onProgress: (share: number) => void) {
  let read = 0;
  const counted = packed.stream().pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      read += chunk.byteLength;
      onProgress(Math.min(read / packed.size, 1));
      controller.enqueue(chunk);
    },
  }));
  const reader = (unpack ? counted.pipeThrough(new DecompressionStream("deflate-raw")) : counted).getReader();
  const decoder = new TextDecoder();
  // Ein Element mit seinen Angaben. In Anführungszeichen darf auch „>“ stehen.
  const element = /<(\/?HealthData|Record|ExportDate|\/?Workout|WorkoutEvent|MetadataEntry|FileReference)\b([^">]*(?:"[^"]*"[^">]*)*)>/g;
  const tally = collect();
  const hours = collectHours();
  // GPS-Dateien gibt es auch zu Spaziergängen und Radfahrten. Gebraucht werden nur Läufe.
  const runs: Run[] = [];
  let run: Run | undefined;
  // Der Puls steht im Export vor den Läufen. Deshalb bleiben bis zum Ende alle Messungen im Speicher, als nackte Zahlen.
  const beats: Beats = new Map();
  let [text, length, started, ended, exported] = ["", 0, false, false, ""];
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      length += part.value.byteLength;
      text += decoder.decode(part.value, { stream: true });
      let end = 0;
      for (const match of text.matchAll(element)) {
        const [all, name, attributes] = match;
        end = match.index + all.length;
        if (name === "Record") {
          tally.add(attributes!);
          hours.add(attributes!);
          if (routes?.size && attributes!.includes('"HKQuantityTypeIdentifierHeartRate"')) {
            const start = toTime(attribute(attributes!, "startDate"));
            const hour = beats.get(hourOf(start));
            const value = Number(attribute(attributes!, "value"));
            if (hour) hour.push(start, value);
            else beats.set(hourOf(start), [start, value]);
          }
        }
        else if (name === "ExportDate") exported = attributes!;
        else if (name === "HealthData") started = true;
        else if (name === "Workout") run = attributes!.includes('"HKWorkoutActivityTypeRunning"') && !attributes!.endsWith("/") ? { files: [], pauses: [], watch: isWatchName(attribute(attributes!, "device")) } : undefined;
        else if (name === "/Workout") {
          if (run?.files.length) runs.push(run);
          run = undefined;
        } else if (name === "FileReference") run?.files.push(nameOf(attribute(attributes!, "path")));
        else if (name === "MetadataEntry") {
          if (run && attribute(attributes!, "key") === "HKTimeZone") run.timeZone = attribute(attributes!, "value");
        } else if (name === "WorkoutEvent") {
          const [type, at] = [attribute(attributes!, "type"), toTime(attribute(attributes!, "date"))];
          // Die Uhr hält von Hand oder von selbst an. Eine offene Pause endet mit dem nächsten „weiter“.
          if (/Type(Motion)?Pause(d)?$/.test(type)) run?.pauses.push([at, Infinity]);
          else if (/Type(Motion)?Resume(d)?$/.test(type)) for (const pause of run?.pauses ?? []) pause[1] = Math.min(pause[1], at);
        }
        else ended = true;
      }
      // Das letzte Element kann mitten im Stück abbrechen, sein Rest kommt mit dem nächsten.
      text = text.slice(Math.max(end, text.lastIndexOf("<")));
      if (!started && length > EARLY) throw new ImportError(FOREIGN);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!started) throw new ImportError(FOREIGN);
  // Ältere ZIP-Formate merken sich nur die letzten 32 Bit der Größe.
  if (size !== undefined && length % 2 ** 32 !== size % 2 ** 32) throw new ImportError(DAMAGED);
  if (!ended) throw new ImportError(INCOMPLETE);
  onProgress(1);
  return { ...tally.finish(exported), health: hours.finish(exported), runs, beats };
}

/** Eine beschädigte Strecke hält die Messwerte nicht auf, sie wird nur gezählt. */
async function readRoutes(file: Blob, entries: Source["routes"], runs: Run[], beats: Beats): Promise<Routes> {
  const found: (Route & { watch: boolean })[] = [];
  let lost = 0;
  for (const { files, pauses, timeZone, watch } of runs) {
    try {
      const texts = [];
      for (const name of new Set(files)) texts.push(await textOf(file, entries?.get(name)));
      const route = routeOf(texts, pauses, timeZone);
      if (route) found.push({ ...route, watch, pulse: pulseIn(beats, Date.parse(route.startedAt), route.endedAt) });
      else lost += 1;
    } catch {
      lost += 1;
    }
  }
  return { routes: withoutDoubles(found), lost };
}

const hourOf = (time: number) => Math.floor(time / 3_600_000);
function pulseIn(beats: Beats, from: number, to: number) {
  const inside = [];
  for (let hour = hourOf(from); hour <= hourOf(to); hour++) {
    const list = beats.get(hour) ?? [];
    for (let index = 0; index < list.length; index += 2) {
      const [start, value] = [list[index]!, list[index + 1]!];
      if (start >= from && start <= to && value >= BEATS.least && value <= BEATS.most) inside.push({ start, value });
    }
  }
  return pulseOf(inside, from, Math.ceil((to - from) / 1000), true) ?? undefined;
}

async function textOf(file: Blob, entry: Entry | undefined) {
  if (!entry || entry.size > LARGEST_ROUTE) throw new ImportError(DAMAGED);
  const { packed, unpack } = await sourceOf(file, entry);
  return new Response(unpack ? packed.stream().pipeThrough(new DecompressionStream("deflate-raw")) : packed).text();
}

const view = async (file: Blob, start: number, length: number) => new DataView(await file.slice(start, start + length).arrayBuffer());

/** Findet die Messwerte in der ZIP-Datei. Das Verzeichnis dafür steht am Ende der Datei. */
async function unzip(file: Blob): Promise<Source> {
  const tailStart = Math.max(0, file.size - 65_557);
  const tail = await view(file, tailStart, 65_557);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at) !== 0x504b0506) at--;
  if (at < 0) throw new ImportError(INCOMPLETE);
  let [length, start] = [tail.getUint32(at + 12, true), tail.getUint32(at + 16, true)];
  // Ab 4 GB stehen die Angaben in einem zweiten Verzeichnis, 20 Byte davor steht, wo.
  if (length === 0xffffffff || start === 0xffffffff) {
    const locator = await view(file, tailStart + at - 20, 20);
    const large = await view(file, Number(locator.getBigUint64(8, true)), 56);
    [length, start] = [Number(large.getBigUint64(40, true)), Number(large.getBigUint64(48, true))];
  }

  const directory = await view(file, start, length);
  let best: Entry | undefined;
  const routes = new Map<string, Entry>();
  for (let entry = 0; entry + 46 <= directory.byteLength && directory.getUint32(entry) === 0x504b0102;) {
    const [nameLength, extraLength, commentLength] = [28, 30, 32].map((offset) => directory.getUint16(entry + offset, true)) as [number, number, number];
    const name = new TextDecoder().decode(new Uint8Array(directory.buffer, entry + 46, nameLength));
    const sizes = [24, 20, 42].map((offset) => directory.getUint32(entry + offset, true));
    const extraEnd = entry + 46 + nameLength + extraLength;
    for (let extra = entry + 46 + nameLength; extra + 4 <= extraEnd; extra += 4 + directory.getUint16(extra + 2, true)) {
      if (directory.getUint16(extra, true) !== 1) continue;
      let field = extra + 4;
      sizes.forEach((value, index) => {
        if (value !== 0xffffffff) return;
        sizes[index] = Number(directory.getBigUint64(field, true));
        field += 8;
      });
    }
    const [size, packedSize, offset] = sizes as [number, number, number];
    // Der Name hängt von der Sprache des iPhones ab. „export_cda.xml“ enthält dieselben Werte in einem anderen Format.
    if (/\.xml$/i.test(name) && !/_cda\.xml$/i.test(name) && size > (best?.size ?? 0)) best = { size, packedSize, offset, method: directory.getUint16(entry + 10, true) };
    else if (/(^|\/)workout-routes\/[^/]+\.gpx$/i.test(name)) routes.set(nameOf(name), { size, packedSize, offset, method: directory.getUint16(entry + 10, true) });
    entry = extraEnd + commentLength;
  }
  if (!best) throw new ImportError(FOREIGN);
  return { ...(await sourceOf(file, best)), routes };
}

async function sourceOf(file: Blob, { size, packedSize, offset, method }: Entry): Promise<Source> {
  if (method !== 0 && method !== 8) throw new ImportError(DAMAGED);
  const local = await view(file, offset, 30);
  const from = offset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  return { packed: file.slice(from, from + packedSize), unpack: method === 8, size };
}
