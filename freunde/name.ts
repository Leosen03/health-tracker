/** Leerzeichen am Rand und Großbuchstaben setzt die Tastatur am Handy oft von selbst. */
export const tidyName = (text: string) => text.trim().toLowerCase();

/** Dieselbe Regel steht an der Tabelle `profiles`. */
export const isName = (text: string) => /^[a-z0-9_]{3,20}$/.test(text);
