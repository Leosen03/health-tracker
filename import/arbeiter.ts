/** Liest die Datei neben der Seite her, damit sie bedienbar bleibt. */
import { type Health, ImportError, type Routes, readExport } from "./lesen";
import type { Found as Values } from "./rechnen";

export type Found = Values & Routes & Health;

export type Message = { percent: number } | { found: Found } | { error: string };
const post = (message: Message) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  let last = -1;
  try {
    const found = await readExport(data, (share) => {
      const percent = Math.floor(share * 100);
      if (percent !== last) post({ percent: (last = percent) });
    });
    post({ found });
  } catch (error) {
    post({ error: error instanceof ImportError ? error.message : "Das hat nicht geklappt. Lade die Seite neu." });
  }
};
