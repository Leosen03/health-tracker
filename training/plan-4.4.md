# Plan 4.4: Belastung und Strecken

Entwurf von Justin am 31.12.2026 bestätigt.

## Fertig: Belastung

`/eintragen/training/belastung` zeigt zwölf Wochen Trainingszeit neben der Erholung. Rechnung in `belastung.ts`, Ansicht in `belastung-ansicht.tsx`, keine neue Tabelle.

## Offen: Strecken aus dem Health-Export

1. **Lesen (fertig, `import/strecken.ts` und `import/lesen.ts`):** Der Import (`import/lesen.ts`) nimmt aus dem Archiv zusätzlich die Läufe aus `Export.xml` und ihre Dateien unter `workout-routes`. Alles läuft wie bisher auf dem Gerät.
2. **Nur die Form speichern (Rechnung fertig):** Auf dem Gerät werden die Koordinaten in Meter ab dem Startpunkt umgerechnet und auf wenige hundert Punkte vereinfacht, jeder mit Tempo. Längen- und Breitengrade verlassen das Gerät nie, auch nicht in Fehlermeldungen. Es gibt keine Karte.
3. **Tabelle (Vorschlag fertig, noch nirgends ausgeführt, `20270126000000_laufstrecken.sql`):** eine Migration mit Zeilenschutz, Export und Löschen wie bei `workouts`. In `health-echt` erst nach Sicherung und Justins ausdrücklichem Ja.
4. **Doppelte Läufe:** Ein Lauf, der schon von Hand eingetragen ist, bekommt die Strecke dazu und zählt nicht zweimal. Noch einmal importieren ändert nichts.
5. **Zeigen:** Strecken als leuchtende Linien im Tab Läufe. Der einzelne Lauf zeigt Zeit, Tempo, Anstieg und Kilometer.

Neue Läufe zeigen ihre Strecke erst nach dem nächsten Export, der Kurzbefehl liefert keine.
