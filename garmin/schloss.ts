// Verschlüsselt den Garmin-Schlüssel, bevor er in die Datenbank geht. Das Geheimnis dafür liegt nur bei Vercel.
import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const secret = () => Buffer.from(process.env.GARMIN_SCHLUESSEL ?? "", "base64");

/** Ohne das Geheimnis gibt es Garmin in der App nicht. Dann fragt sie auch die Tabelle nicht ab, die es vielleicht noch nicht gibt. */
export const garminReady = () => secret().length === 32;

/** Aufbau wie bei den Fotos: Startwert (12), Prüfwert (16), Inhalt. Die Person ist mit abgesichert, eine vertauschte Zeile lässt sich nicht öffnen. */
export function lockKey(key: string, person: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(), iv).setAAD(Buffer.from(person));
  const body = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function unlockKey(content: string, person: string) {
  const bytes = Buffer.from(content, "base64");
  const decipher = createDecipheriv("aes-256-gcm", secret(), bytes.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(person)).setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}
