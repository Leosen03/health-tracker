# Plan 1.11: Garmin anbinden

**Status:** Freigegeben von Leandro am 30.12.2026. Block A und die Aufgaben 4 und 5 sind gebaut (Stand 31.12.2026), die SQL-Datei ist noch nirgends ausgeführt. Einrichten: `garmin/anleitung.md`. Offen sind die Texte in `heute`, `schlaf` und `herz` (Aufgabe 6) und der Vergleich (Aufgabe 7).

**Ziel:** Leandros Garmin-Uhr füllt die App jeden Tag von selbst mit Schlaf, Ruhepuls, HRV und Schritten.

**Quellen:** Garmins [FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) und [Schnittstelle](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/), Stand Dezember 2026. Die Felder sind am 31.12.2026 mit der echten Uhr geprüft (Liste auf dem Branch `l/1.11-vertrag`).

## So fühlt es sich an

1. Unter „Konto“ steht bei gewählter Garmin-Uhr „Garmin verbinden“. Du fügst deinen Schlüssel ein, die App probiert ihn sofort aus.
2. Klappt es, holt sie die letzten 28 Tage. Danach steht dort „Verbunden, zuletzt geholt um …“.
3. Morgens öffnest du die App. Sie zeigt sofort, was da ist, und holt Neues im Hintergrund.
4. Läuft der Schlüssel ab, steht das auf „Heute“ und unter „Konto“, mit dem Weg zum neuen Schlüssel.
5. „Verbindung trennen“ löscht den Schlüssel aus der App. Deine Werte bleiben.

## Was wir holen

| Unser Wert | Garmin | Höchstens auf einmal |
|---|---|---|
| `sleep_minutes` | `dailySleepSummariesByDate`, Tag des Aufwachens | 31 Tage |
| `hrv_garmin` | `hrv/daily`, Feld `lastNightAvg` | nicht angegeben |
| `steps` | `stats/steps/daily`, Feld `totalSteps` | 28 Tage |
| `resting_hr` | `dailyHeartRate`, Feld `restingHeartRate` | 1 Tag je Abfrage |

**Beachten:**

- **Ruhepuls nicht aus der Tagesübersicht nehmen.** Fehlt er dort, setzt Garmin laut Doku den niedrigsten Puls des Tages ein. Das wäre ein geschätzter Wert.
- **Schlaf ohne Wachzeit:** Die Doku sagt nur „gemessene Schlafzeit ohne Nickerchen“. In der Probe war sie gleich der Summe aus tief, leicht und REM, also ohne Wachzeit. Geprüft ist das erst an einer Nacht.
- **Phasen nur als Summe je Nacht.** Ein Verlauf mit Uhrzeiten fehlt in der Schnittstelle. Der Mond unter „Schlaf“ zeigt für Garmin deshalb keine Phasen, und die App sagt das.
- **Schritte nur für abgeschlossene Tage**, sonst stünde mittags eine halbe Zahl da.
- Fehlt ein Wert, speichern wir nichts. 0 zählt als fehlend.

## Entscheidungen

- **Eigene Tabelle `garmin_connections`**, eine Zeile je Person: verschlüsselter Schlüssel, letzter Versuch, letzter Erfolg, Fehlercode. Den Schlüssel kann auch die eigene Person nicht zurücklesen.
- **Verschlüsselt wie die Fotos** (AES-256-GCM), aber mit einem eigenen Geheimnis `GARMIN_SCHLUESSEL` auf dem Server. Die Kennung der Person ist mit abgesichert, vertauschte Zeilen lassen sich nicht öffnen. Fotos und Garmin hängen so nicht am selben Geheimnis.
- **Zugriffstoken nie speichern.** Der Server holt es bei jedem Lauf neu.
- **Abrufen beim Öffnen der App und einmal täglich.** Beim Öffnen höchstens alle 30 Minuten, die Datenbank vergibt den Versuch nur einmal. Der tägliche Lauf nutzt Zeitplan und `CRON_SECRET` wie die Erinnerung.
- **Jeder Lauf holt sieben Tage** und überschreibt sie. So füllen sich Lücken, und Korrekturen von Garmin kommen an. Beim Ruhepuls kostet jeder Tag eine Abfrage: Beim Öffnen sind es deshalb nur heute und gestern, im täglichen Lauf alle sieben.
- **Ein eigener Speicherweg `save_garmin`**, nur für den Server. Er setzt Person und Quelle fest und speichert nichts, wenn die Verbindung inzwischen getrennt ist.
- **Nicht in die Sicherung.** Nach einem Verlust verbindet man Garmin neu, wie bei den anderen Schlüsseln.
- **Teilen in Gruppen ist erlaubt**, so entschieden von Leandro (`docs/decisions.md`). In den Gruppen ändert sich nichts.

## Aufgaben

**Block A**

1. **Probe mit dem echten Schlüssel.** Ein kleines Skript fragt den Schlüssel verdeckt ab und zeigt nur Feldnamen, „vorhanden“ oder „fehlt“ und ob Schlaf und Phasen zusammenpassen. Keine Werte in Dateien oder Protokollen.
   Fertig: Die Liste, was die Uhr liefert, steht in `contracts/README.md` (Justin bestätigt).
2. **Datenbank.** `20270127000000_garmin.sql`: Tabelle, Rechte, `save_garmin`, Vergabe des Versuchs, Herunterladen ohne Schlüssel, Löschen. Die Nummern davor sind inzwischen vergeben.
3. **Holen und umrechnen.** Token, vier Abfragen, Prüfung mit denselben Grenzen wie der Empfang.

**Block B**

4. **Verbinden und trennen** unter „Konto“.
5. **Täglicher Lauf und Abruf beim Öffnen.** Danach erscheinen neue Werte ohne Neuladen.
6. **Texte:** „Garmin ist noch nicht verbunden“ auf „Heute“, „Herz“, „Schlaf“ und „Konto“, dazu die Datenschutzseite und `docs/decisions.md`. `heute`, `schlaf` und `contracts` prüft Justin.
7. **Drei Tage mit Garmin Connect vergleichen**, Protokoll außerhalb des Repos.

Aufgabe 2 bis 5 berühren Schlüssel und Gesundheitsdaten. Die baut `spezialist` im kritischen Teil, `pruefer` prüft sofort.

## Tests

| Bereich | Was der Test zeigt |
|---|---|
| Umrechnen | Fehlende Felder, 0, unmögliche Werte, leere Antwort (204), Schlaf unter einer Minute |
| Zeit | Beide Zeitumstellungen, Mitternacht, Nacht über den Jahreswechsel |
| Doppelt | Zweimal und gleichzeitig holen ergibt dieselben Zeilen |
| Zwei Quellen | Ein Wert von Hand gewinnt, Apple und Garmin bleiben getrennt |
| Fremdes Konto | Kommt an keine Verbindung, auch nicht direkt an der App vorbei. Der Schlüssel ist für niemanden lesbar |
| Verschlüsselung | Vertauschte Person, falsches Geheimnis und veränderter Inhalt scheitern |
| Trennen | Während eines laufenden Abrufs getrennt: danach wird nichts gespeichert |
| Fehler | 401 heißt „Schlüssel abgelaufen“, 429 heißt warten, Garmin antwortet nicht: Die App bleibt benutzbar |
| Protokoll | Weder Schlüssel noch Token noch Werte stehen darin |
| Löschen | „Alles löschen“ und „Konto löschen“ entfernen die Verbindung |
| Browser | Verbinden, Fehler, Trennen auf iPhone und PC, mit nachgestelltem Garmin |

## Was andere tun müssen

- **Justin:** `GARMIN_SCHLUESSEL` in Vercel anlegen, je ein eigener Wert für Production und Preview.
- **Leandro:** Schlüssel bei Garmin erstellen (ein Jahr gültig), SQL-Datei nach einer Sicherung erst in `health-test`, dann in `health-echt` ausführen, drei Tage vergleichen.

## Nicht dabei

Body Battery, Stress, VO₂max, Blutsauerstoff, Summen der Schlafphasen und Werte, die älter als 28 Tage sind: Aufgabe 2.8. Läufe von der Uhr: Aufgabe 4.4.
