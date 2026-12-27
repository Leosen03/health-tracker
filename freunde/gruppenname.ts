export const MAX_GROUP_NAME = 40;

/** Dieselbe Regel steht an der Tabelle `groups`: 1 bis 40 Zeichen, keine Steuerzeichen, auch keine für die Schreibrichtung. */
export const isGroupName = (text: string) =>
  [...text].length >= 1 && [...text].length <= MAX_GROUP_NAME && text === text.trim() && !/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(text);
