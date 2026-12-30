"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, Card, Notice, Section } from "../ui/bausteine";
import { Button } from "../ui/knopf";
import styles from "./ernaehrung.module.css";
import { bareJpeg } from "./foto";
import { PAGE } from "./gemeinsam";
import type { Recipe } from "./rezept";
import { removeRecipePhoto, saveRecipePhoto } from "./rezeptfoto-aktionen";
import { Plate } from "./teller";

/** Längste Seite in Pixeln. Reicht auch auf einem scharfen Bildschirm für die größte Anzeige. */
const SIZE = 960;

/** Das Foto des Rezepts. Ohne eins, oder wenn es nicht lädt, steht der gezeichnete Teller da. Der Name steht immer daneben. */
export function RecipePicture({ recipe }: { recipe: Recipe }) {
  const image = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const { photo } = recipe;
  useEffect(() => {
    // Scheiterte das Laden schon, bevor die Seite bereit war, hat das niemand gemeldet.
    if (image.current?.complete && image.current.naturalWidth === 0) setBroken(photo);
  }, [photo]);
  if (!photo || broken === photo) return <Plate recipe={recipe} />;
  // Kein next/image: Das Foto ist privat und schon klein, der Bilddienst dürfte es weder sehen noch behalten.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={image} className={styles.dishPhoto} src={`${PAGE}/fotos/${photo}`} alt="" loading="lazy" decoding="async" onError={() => setBroken(photo)} />;
}

/** Verkleinert das Foto und zeichnet es neu. Danach fällt alles weg, was nicht zum Bild gehört, auch der Aufnahmeort. */
async function prepare(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, SIZE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d")!;
  // JPEG kennt kein „durchsichtig“, daraus würde Schwarz.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const drawn = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  const bare = drawn && bareJpeg(new Uint8Array(await drawn.arrayBuffer()));
  if (!bare) throw new Error("Bild");
  return new Blob([bare], { type: "image/jpeg" });
}

type State = { said: string } | { error: string } | undefined;

/** Foto wählen, ersetzen oder entfernen. Speichert sofort und unabhängig vom Formular darunter. */
export function RecipePhoto({ recipe }: { recipe: Recipe }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLDivElement>(null);
  const [state, run, pending] = useActionState(async (_: State, file: File | null): Promise<State> => {
    const form = new FormData();
    if (file) {
      try {
        form.set("recipe", recipe.id);
        form.set("photo", await prepare(file));
      } catch {
        return { error: "Dieses Foto lässt sich nicht öffnen. Nimm ein anderes." };
      }
    }
    try {
      const result = await (file ? saveRecipePhoto(form) : removeRecipePhoto(recipe.photo!));
      if ("error" in result) return result;
      // „Entfernen“ verschwindet. Ohne neuen Platz ginge der Tastaturfokus verloren.
      if (!file) choose.current?.querySelector("button")?.focus();
      return { said: file ? "Das Foto ist gespeichert." : "Das Foto ist entfernt." };
    } catch (error) {
      unstable_rethrow(error); // Weiterleitungen zur Anmeldung sind für Next.js auch Fehler.
      // Vielleicht ging nur die Antwort verloren. Ohne Internet führte das Neuladen auf eine leere Seite.
      if (navigator.onLine) router.refresh();
      return { error: "Keine Verbindung. Lade die Seite neu und sieh nach, ob es trotzdem gespeichert ist." };
    }
  }, undefined);

  return (
    <Section title="Foto">
      <div className={styles.photoBox}>
        <Card>
          <div className={styles.photoForm}>
            <div className={styles.photoNow}><RecipePicture recipe={recipe} /></div>
            <div ref={choose}>
              <WhenReady>
                <input ref={input} type="file" accept="image/*" hidden aria-label="Foto" onChange={({ target }) => {
                  const file = target.files?.[0];
                  target.value = ""; // Sonst ließe sich dasselbe Foto nach einem Fehler nicht noch einmal wählen.
                  if (file) startTransition(() => run(file));
                }} />
                <Actions>
                  <Button pending={pending} onClick={() => input.current?.click()}>{recipe.photo ? "Foto ersetzen" : "Foto wählen"}</Button>
                  {recipe.photo && <Button look="plain" aria-disabled={pending} onClick={() => !pending && startTransition(() => run(null))}>Foto entfernen</Button>}
                </Actions>
              </WhenReady>
            </div>
          </div>
        </Card>
        {!pending && state && <Notice tone={"error" in state ? "bad" : "good"}>{"error" in state ? state.error : state.said}</Notice>}
      </div>
    </Section>
  );
}
