export const MAX_GROUP_NAME = 40;

/** Dieselbe Regel steht an der Tabelle `groups`: bis 40 Zeichen, mindestens ein sichtbares, keine Steuerzeichen, auch keine für die Schreibrichtung. */
export const isGroupName = (text: string) =>
  [...text].length <= MAX_GROUP_NAME && text === text.trim() && /[^\s\p{Default_Ignorable_Code_Point}\u2800]/u.test(text) && !/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(text);
