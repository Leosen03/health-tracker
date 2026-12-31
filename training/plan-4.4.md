# Plan 4.4: Belastung und Strecken

Entwurf von Justin am 31.12.2026 bestätigt.

## Fertig: Belastung

`/eintragen/training/belastung` zeigt zwölf Wochen Trainingszeit neben der Erholung. Rechnung in `belastung.ts`, Ansicht in `belastung-ansicht.tsx`, keine neue Tabelle.

## Fertig: Strecken aus dem Health-Export

1. **Lesen:** `import/lesen.ts` nimmt aus dem Archiv die Läufe und ihre Dateien unter `workout-routes`, `import/strecken.ts` rechnet sie auf dem Gerät um. Pausen zählen nicht zur Zeit.
2. **Nur die Form:** Gespeichert sind höchstens 242 Punkte mit ganzen Metern und Sekunden ab dem Start. Längen- und Breitengrade verlassen das Gerät nie, und der Server lehnt sie ab (`import/laeufe.ts`). Es gibt keine Karte.
3. **Tabelle:** `workout_routes`, Datei `20270126000000_laufstrecken.sql`.
4. **Doppelte Läufe:** Ein eingetragener Lauf bekommt die Strecke dazu. Noch einmal importieren ändert nichts. Wer einen importierten Lauf löscht und danach wieder importiert, hat ihn wieder.
5. **Zeigen:** `training/strecke.tsx` mit den Linien aus `training/linie.ts`, im Tab Läufe und beim einzelnen Lauf.

Neue Läufe zeigen ihre Strecke erst nach dem nächsten Export, der Kurzbefehl liefert keine. Importierte Läufe haben keine Kalorien, denn Apple rechnet anders als die App.
