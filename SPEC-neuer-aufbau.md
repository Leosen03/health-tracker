# Änderung der Spezifikation: Neuer Aufbau der App

**Status:** Von Leandro freigegeben am 30.12.2026. Justins Freigabe steht aus.
**Grundlage:** [SPEC.md](SPEC.md) und Leandros klickbarer Entwurf vom 30.12.2026. Was hier nicht steht, gilt dort weiter. Nach dem Umbau übernehmen wir das Ergebnis in `SPEC.md`.

## Ziel

Alles, was man täglich braucht, ist mit einem Tipp erreichbar. Ernährung und Training bekommen dafür einen eigenen Platz in der Leiste. Das Aussehen bleibt, nur die Ernährung wird neu gestaltet.

## Navigation

| Leiste unten | Tabs oben |
|---|---|
| Heute | Übersicht, Trends |
| Einträge | Tagebuch, Gewohnheiten, Atemübung |
| Ernährung | Kalorientracker, Rezepte |
| Training | Übersicht, Läufe, Übungen |
| Wir | keine, bleibt wie bisher |

- Freunde und Konto bleiben oben rechts.
- Die vorhandenen Adressen bleiben gleich, damit Links aus Mitteilungen und vom Home-Bildschirm weiter gehen. `/eintragen` leitet zum Tagebuch weiter.
- „Labor“ entfällt ganz, so entschieden am 30.12.2026. Zusammenhänge und Gesundheitsakte bleiben geplant, werden aber vorerst nicht gebaut. Experimente und Coach verschwinden mit aus der App, ihre Aufgaben bleiben stehen.
- Schlaf, Herz, Gewicht und Archiv liegen unter „Trends“ und sind damit einen Tipp weiter weg als heute.

## Neues Verhalten

### 1. Tagebuch

- Der heutige Tag bleibt offen: Alles schon Eingetragene steht da und lässt sich ergänzen. Darunter stehen die letzten Tage, die sich ebenfalls ändern lassen.
- Jede Eingabe wird sofort gespeichert. Die Notiz speichert kurz nach dem Tippen.
- Koffein, Alkohol und Minuten zählen sich über den Tag zusammen. Jedes Getränk behält seine Uhrzeit, sie lässt sich ändern. Koffein lässt sich weiter frei in mg eintippen.
- Stimmung, Energie und Stress haben einen Wert für den Tag, es gilt der letzte. **Wird er geändert, steht darunter „Geändert“ mit allen Werten und Uhrzeiten**, etwa „08:10 gut → 18:05 mittel“. In der Liste der letzten Tage steht der vorige Wert dabei.
- Wer innerhalb von zehn Minuten berichtigt, hat sich vertippt. Dann erscheint kein Hinweis. An vergangenen Tagen ersetzt eine Änderung den Wert ebenfalls ohne Hinweis. Wer einen Wert abwählt, löscht ihn für diesen Tag samt Verlauf.
- Notiz und eigene Felder gibt es einmal pro Tag, eine Änderung ersetzt den alten Stand.
- Um Mitternacht beginnt ein leerer Tag, auch wenn die App offen ist. Was davor eingegeben wurde, bleibt beim alten Tag. Es gilt die Zeitzone des Geräts.
- Ohne Internet bleibt die Eingabe auf der Seite stehen, mit „Noch nicht gespeichert“, und wird gesendet, sobald es wieder geht. Auf dem Gerät wird nichts abgelegt. Wer die App vorher schließt, verliert sie.

### 2. Kalorientracker

- Oben eine Woche zum Antippen, darunter Kalorien und Ringe für Kalorien, Kohlenhydrate, Eiweiß und Fett.
- Vier Mahlzeiten: Frühstück, Mittagessen, Abendessen, Snacks. Das Plus öffnet Suche, Barcode und eigene Produkte.
- Das Kalorienziel verteilt sich auf die Mahlzeiten: 30, 40, 25 und 5 %. Das ist eine Annahme, keine Empfehlung.
- Darunter Gewicht, sportliche Aktivität und Wasser. Verbrannte Kalorien erhöhen das Ziel nicht. Fehlende Werte bleiben leer.
- Die Zitrusscheibe im Wasserglas entfällt.

### 3. Rezepte

- Suche, Filter und Reihen nach Mahlzeit, wie im Entwurf. Anlegen und Einkaufsliste stehen direkt darunter.
- Es gibt nur eigene Rezepte. Neu und freiwillig sind Mahlzeit, Dauer, „Vegetarisch“ und ein Foto. Ohne Foto erscheint ein gezeichneter Platzhalter.
- Bilder und Texte aus anderen Apps übernehmen wir nicht.

### 4. Training

- **Übersicht:** Woche, Monat oder Jahr mit Zeit, Workouts, Sätzen und Wiederholungen. Darunter die eigenen Workouts mit Hinweis auf das nächste, dann die letzten Trainings.
- **Läufe:** dieselben Zeiträume mit Zeit, Anzahl und Distanz. Die Strecke trägt man freiwillig selbst ein. Fehlt sie bei einem Lauf, fehlen dort auch Distanz und Tempo, und die Summe sagt, für wie viele Läufe sie gilt.
- **Übungen:** alle Übungen und der Fortschritt.
- Plan, Trainingstage und Ziel ändert man über das Menü eines Workouts. Die Kacheln für Kalorien, Eiweiß, Kohlenhydrate, Gewicht und Schritte entfallen hier, die Werte stehen unter Ernährung oder Heute.

## Daten

| Stelle | Änderung an der Datenbank |
|---|---|
| Tagebuch | Nur der Name des Getränks, bisher steht dort allein das Koffein. `entries` erlaubt schon mehrere Zeilen am Tag: Jedes Getränk und jede geänderte Stufe ist eine eigene. Alte Einträge passen ohne Umrechnen |
| Mahlzeit | Neue Angabe im Tagesprotokoll. Ältere Einträge werden nach Uhrzeit zugeordnet, Nachmittag gilt als Snack |
| Rezepte | Mahlzeit, Dauer, „Vegetarisch“ |
| Rezeptfotos | Eigene Ablage, zählt zu den 20 MB je Konto |
| Läufe | Strecke |
| Training | Keine. Die Summen rechnet unser Server aus allen Trainings des Zeitraums, bisher lädt die App nur die letzten 50. Die Datenbank weiß nicht, welche Übung nur Aufwärmen oder Dehnen ist |

Alles Neue gehört auch in Herunterladen, Löschen, Sicherung und Lesezugang. Tabellen ändert nur Leandro, nach einer Sicherung.

## Reihenfolge

| Block | Inhalt | Ordner von |
|---|---|---|
| A | Leiste, Tabs, Weiterleitung | Justin |
| B | Tagebuch | Leandro |
| C | Kalorientracker und Rezepte ohne Fotos | Leandro |
| D | Training: Übersicht, Läufe, Übungen | Justin |
| E | Rezeptfotos | Leandro |

Block A kommt zuerst. Jeder Block ist für sich nutzbar.

## Fertig, wenn

1. Jede bisherige Funktion ist weiter erreichbar, außer den hier genannten Kacheln und der Zitrusscheibe.
2. Alte Adressen führen zum richtigen Ziel.
3. Morgens Kaffee, mittags Espresso: Beide stehen mit Uhrzeit im selben Tag, ohne „Ändern“ oder „Speichern“.
4. Eine nach mehr als zehn Minuten geänderte Stimmung zeigt „Geändert“ mit beiden Werten. Der Abend-Rückblick zeigt den letzten.
5. Bleibt die App über Mitternacht offen, landet nichts am falschen Tag, auch nicht bei Zeitumstellung.
6. Doppelt gesendete Eingaben stehen nur einmal da. Ohne Internet geht auf der offenen Seite nichts verloren.
7. Alle Seiten sind ohne Daten verständlich, hell und dunkel, ab 320 Pixel Breite, auf iPhone und PC.
8. `npm run check` ist grün, kein vorhandener Test wurde abgeschwächt. Tests für die alte Navigation werden angepasst, nicht gelöscht.

## Offen

| Punkt | Nötig bis |
|---|---|
| Justins Zustimmung. Der Umbau ändert seine Entscheidungen zu den fünf Bereichen (23.12.2026) und zur Tageszeit ohne eigene Spalte (Vorschlag vom 26.12.2026) | im Pull Request, auch nach dem Zusammenführen (Leandro, 30.12.2026) |
| Wer baut die Blöcke A und D in Justins Ordnern? | geklärt am 30.12.2026: Leandro lässt sie bauen |

## Später

- Fertige Rezepte: brauchen Texte und Bilder mit geklärten Rechten.
- Strecke von der Uhr: Sie schickt nur alle Kilometer des Tages zusammen, Gehen und Laufen.
