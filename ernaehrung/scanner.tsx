"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Icon } from "../ui/symbole";
import { parseBarcode } from "./barcode";
import styles from "./ernaehrung.module.css";

const INTERVAL_MS = 250;
const MAX_SIDE = 1280;

/** Warum die Kamera aus ist. */
export const problems = {
  denied: "Die Kamera ist nicht erlaubt. Du kannst sie in den Einstellungen deines Geräts erlauben oder die Nummer eintippen.",
  missing: "Keine Kamera gefunden. Tipp die Nummer ein.",
  failed: "Scannen klappt gerade nicht. Versuch es noch einmal oder tipp die Nummer ein.",
  paused: "Die Kamera ist aus, weil die App im Hintergrund war. Tippe auf „Kamera einschalten“, um weiterzumachen.",
};
export type Problem = keyof typeof problems;

// Immer dasselbe Objekt, sonst lädt der Leser die WASM-Datei bei jedem Start neu. Sie kommt von der eigenen Adresse, nie von einem CDN.
const overrides = { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/zxing/zxing_reader.wasm" : prefix + path) };

/** Lädt den Leser erst beim Scannen. */
async function loadReader() {
  const { prepareZXingModule, purgeZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  try {
    await prepareZXingModule({ overrides, fireImmediately: true });
  } catch (error) {
    // Der Leser merkt sich auch ein gescheitertes Laden. Ohne das hier schlüge jeder weitere Versuch fehl.
    purgeZXingModule();
    throw error;
  }
  return (image: ImageData) => readBarcodes(image, { formats: ["EAN13", "EAN8", "UPCA", "ITF14"], tryHarder: true, maxNumberOfSymbols: 1 });
}

function explain(error: unknown): Problem {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
  return "failed";
}

/** Die Lampe kennt TypeScript nicht, und nicht jede Kamera hat eine. */
type Light = { torch?: boolean };

/**
 * Liest Barcodes mit der Kamera. Sie läuft genau so lange, wie es dieses Bauteil gibt. Nach `onCode` und `onProblem` ist sie aus.
 * Die Bilder bleiben im Browser, nach außen geht nur die Nummer. Ein Code gilt erst, wenn er zweimal hintereinander gelesen wurde.
 */
export function Scanner({ onCode, onProblem }: { onCode: (code: string) => void; onProblem: (problem: Problem) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [light, setLight] = useState(false);
  const found = useEffectEvent(onCode);
  const failed = useEffectEvent(onProblem);

  useEffect(() => {
    const element = video.current!;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const end = () => {
      stopped = true;
      clearTimeout(timer);
      for (const part of stream?.getTracks() ?? []) part.stop();
      if (stream && element.srcObject === stream) element.srcObject = null;
    };
    const fail = (problem: Problem) => {
      if (stopped) return;
      end();
      failed(problem);
    };
    const hidden = () => document.visibilityState === "hidden" && fail("paused");
    const left = () => fail("paused");
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", left);

    const run = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("Keine Kamera", "NotFoundError");
      const reader = loadReader();
      reader.catch(() => {}); // Fehler kommen beim Warten unten an.
      // Ohne Wunschgröße liefert das iPhone 640 × 480, auf dem ganzen Bildschirm wäre das unscharf.
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (stopped) return end();
      element.srcObject = stream;
      await element.play();
      if (stopped) return;
      const [camera] = stream.getVideoTracks();
      if ((camera?.getCapabilities?.() as Light | undefined)?.torch) setTrack(camera);
      const read = await reader;

      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      let last: string | null = null;
      while (!stopped) {
        await new Promise((resolve) => (timer = setTimeout(resolve, INTERVAL_MS)));
        if (!element.videoWidth) continue;
        const scale = Math.min(1, MAX_SIDE / Math.max(element.videoWidth, element.videoHeight));
        canvas.width = Math.round(element.videoWidth * scale);
        canvas.height = Math.round(element.videoHeight * scale);
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        const results = await read(context.getImageData(0, 0, canvas.width, canvas.height));
        if (stopped) return;
        const code = results.map(({ text }) => parseBarcode(text)).find((parsed) => "code" in parsed)?.code;
        if (code && code === last) {
          end();
          return found(code);
        }
        last = code ?? last;
      }
    };
    run().catch((error) => fail(explain(error)));

    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", left);
      end();
    };
  }, []);

  return (
    <>
      <video ref={video} className={styles.camera} playsInline muted aria-label="Kamerabild" />
      {track && (
        <button type="button" className={styles.torch} aria-label="Licht" aria-pressed={light}
          onClick={() => track.applyConstraints({ advanced: [{ torch: !light } as MediaTrackConstraintSet] }).then(() => setLight(!light), () => setTrack(undefined))}>
          <Icon name="sun" />
        </button>
      )}
    </>
  );
}
