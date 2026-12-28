import { createHash, randomBytes } from "node:crypto";

/** Ohne I, L, O und U: So verwechselt beim Abtippen niemand etwas. 32 Zeichen, also genau 5 Bit je Zeichen. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 20;

/** Ein neuer Einladungscode mit 100 Bit Zufall, in Vierergruppen: „7K3M-…“. */
export const newCode = () => [...randomBytes(LENGTH)].map((byte) => LETTERS[byte % 32]).join("").replace(/(.{4})(?=.)/g, "$1-");

/** Räumt Eingetipptes auf. Null, wenn es kein Code sein kann. */
export function readCode(text: string) {
  const code = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return code.length === LENGTH && [...code].every((letter) => LETTERS.includes(letter)) ? code : null;
}

/** Gespeichert wird allein diese Prüfsumme. Erwartet einen Code aus readCode(). */
export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
