// Was ein Foto zum Rezept sein darf. Der Browser bereitet es damit vor, der Server prüft es mit denselben Regeln.

/** Eine Server Action nimmt höchstens 1 MB an, das Formular drum herum zählt mit. */
export const MAX_PHOTO = 900_000;

/** Was zum Bild selbst gehört: Tabellen, Aufbau und Bilddaten. Angaben, Kommentare, Vorschaubilder und Farbprofile gehören nicht dazu. */
const NEEDED = new Set([0xc0, 0xc1, 0xc2, 0xc4, 0xda, 0xdb, 0xdd]);
const [SCAN, END] = [0xda, 0xd9];

/** Der kurze Kopf „JFIF“ sagt nur, dass es ein JPEG ist. Mit Vorschaubild wäre er länger als 16 Byte. */
const isPlainHead = (bytes: Uint8Array, at: number, length: number) => at === 2 && bytes[at + 1] === 0xe0 && length === 16 && String.fromCharCode(...bytes.subarray(at + 4, at + 9)) === "JFIF\0";

/**
 * Das Bild ohne alles, was nicht zum Bild gehört, auch ohne Aufnahmeort. null, wenn es kein vollständiges JPEG ist.
 * Neu zeichnen reicht nicht: Safari schreibt auch in ein frisch gezeichnetes Bild eigene Angaben.
 */
export function bareJpeg(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const parts = [bytes.subarray(0, 2)];
  const seen = new Set<number>();
  for (let at = 2; at + 1 < bytes.length;) {
    const marker = bytes[at + 1]!;
    if (bytes[at] !== 0xff) return null;
    if (marker === 0xff) { // Füllbyte
      at++;
      continue;
    }
    if (marker === END) {
      // Was danach noch kommt, gehört nicht mehr zum Bild.
      if (!seen.has(SCAN)) return null;
      parts.push(bytes.subarray(at, at + 2));
      const bare = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let to = 0;
      for (const part of parts) {
        bare.set(part, to);
        to += part.length;
      }
      return bare;
    }
    const length = (bytes[at + 2]! << 8) | bytes[at + 3]!;
    let end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    // Nach diesem Abschnitt folgen die Bilddaten bis zum nächsten. Darin steht hinter 0xff nur 0 oder eine Marke zum Neuansetzen.
    if (marker === SCAN) while (end + 1 < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0 && !(bytes[end + 1]! >= 0xd0 && bytes[end + 1]! <= 0xd7))) end++;
    if (NEEDED.has(marker) || isPlainHead(bytes, at, length)) parts.push(bytes.subarray(at, end));
    seen.add(marker);
    at = end;
  }
  return null;
}

/** Für den Server: ein vollständiges JPEG, klein genug und ohne irgendeine Angabe daneben. */
export const isBarePhoto = (bytes: Uint8Array) => bytes.length <= MAX_PHOTO && bareJpeg(bytes)?.length === bytes.length;
