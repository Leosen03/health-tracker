"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { startTransition, useActionState, useRef } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, Button, Card, Notice } from "../ui/bausteine";
import { removePicture, savePicture } from "./aktionen";
import { Avatar } from "./bild";
import type { Person } from "./daten";
import styles from "./freunde.module.css";

const SIZE = 256;

/** Schneidet die Mitte quadratisch aus und verkleinert sie. Neu gezeichnet verliert das Bild alle Angaben, auch den Aufnahmeort. */
async function square(file: File) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d")!;
  // JPEG kennt kein „durchsichtig“, daraus würde Schwarz.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, SIZE, SIZE);
  context.imageSmoothingQuality = "high";
  const side = Math.min(image.width, image.height);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Bild"))), "image/jpeg", 0.85));
}

type State = { said: string } | { error: string } | undefined;

/** Bild wählen, ersetzen oder entfernen. Speichert sofort. */
export function PictureForm({ person }: { person: Person }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLDivElement>(null);
  const [state, run, pending] = useActionState(async (_: State, file: File | null): Promise<State> => {
    const form = new FormData();
    if (file) {
      try {
        form.set("picture", await square(file));
      } catch {
        return { error: "Dieses Bild lässt sich nicht öffnen. Nimm ein anderes." };
      }
    }
    try {
      const result = await (file ? savePicture(form) : removePicture());
      if ("error" in result) return result;
      // „Entfernen“ verschwindet. Ohne neuen Platz ginge der Tastaturfokus verloren.
      if (!file) choose.current?.querySelector("button")?.focus();
      return { said: file ? "Dein Bild ist gespeichert." : "Dein Bild ist entfernt." };
    } catch (error) {
      unstable_rethrow(error); // Weiterleitungen zur Anmeldung sind für Next.js auch Fehler.
      // Vielleicht ging nur die Antwort verloren. Ohne Internet führte das Neuladen auf eine leere Seite.
      if (navigator.onLine) router.refresh();
      return { error: "Keine Verbindung. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };
    }
  }, undefined);

  return (
    <>
      <Card>
        <div className={styles.picture}>
          <Avatar person={person} large />
          <div ref={choose}>
            <WhenReady>
              <input ref={input} type="file" accept="image/*" hidden aria-label="Bild" onChange={({ target }) => {
                const file = target.files?.[0];
                target.value = ""; // Sonst ließe sich dasselbe Bild nach einem Fehler nicht noch einmal wählen.
                if (file) startTransition(() => run(file));
              }} />
              <Actions>
                <Button pending={pending} onClick={() => input.current?.click()}>{person.picture ? "Bild ändern" : "Bild wählen"}</Button>
                {person.picture && <Button look="plain" aria-disabled={pending} onClick={() => !pending && startTransition(() => run(null))}>Entfernen</Button>}
              </Actions>
            </WhenReady>
          </div>
        </div>
      </Card>
      {!pending && state && <Notice tone={"error" in state ? "bad" : "good"}>{"error" in state ? state.error : state.said}</Notice>}
    </>
  );
}
