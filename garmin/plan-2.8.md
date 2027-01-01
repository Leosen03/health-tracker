# Plan 2.8: Garmin-Extras

**Status:** Gebaut am 01.01.2027 mit nachgestelltem Garmin. Die SQL-Datei ist seit dem 01.01.2027 in beiden Projekten ausgeführt. Die Probe mit der echten Uhr am selben Tag bestätigt die Felder für Body Battery und Stress. Für Blutsauerstoff kam kein Schnitt und für VO₂max kein Tag, diese beiden Felder sind also noch nicht bestätigt.

**Ziel:** Body Battery, Stress, Blutsauerstoff und VO₂max von Leandros Uhr stehen unter „Herz und Körper“.

**Quelle:** Garmins [Beschreibung der Schnittstelle](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/), gelesen am 01.01.2027.

## Was wir holen

| Unser Wert | Garmin | Bedeutung |
|---|---|---|
| `body_battery_high` | `v2/dailysummaries`, Feld `bodyBattery.maxValue` | höchster Stand des Tages, 5 bis 100 |
| `stress` | dieselbe Abfrage, Feld `stress.avgLevel` | Schnitt des Tages, 1 bis 100 |
| `oxygen_saturation` | dieselbe Abfrage, Feld `pulseOx.avgValue` | Schnitt des Tages in Prozent, 50 bis 100 |
| `vo2max` | `maxmet/daily`, Feld `generic.vo2MaxPreciseValue`, sonst `vo2MaxValue` | vom Gehen und Laufen, nicht vom Radfahren |

- **Nur abgeschlossene Tage.** Schnitt und Höchststand stehen vorher nicht fest.
- **Immer 28 Tage,** denn das kostet zusammen nur zwei Abfragen und ein Token. Lücken füllen sich so von selbst.
- **Kein Ruhepuls aus der Tagesübersicht.** Fehlt er, setzt Garmin dort den niedrigsten Puls des Tages ein.
- Was fehlt, 0 ist oder außerhalb liegt, speichern wir nicht.

## Entscheidungen

- **`health_values` statt neuer Tabelle.** Neue Messwerte sind dort vorgesehen. Herunterladen, Löschen und Sicherung nehmen sie schon mit.
- **Eigener Speicherweg `save_garmin_values`,** nur für den Server. Wie `save_garmin` setzt er Person und Quelle selbst und speichert nichts, wenn die Verbindung inzwischen getrennt ist.
- **Eine Zugabe.** Die Werte kommen erst nach Schlaf, Ruhepuls, HRV und Schritten. Scheitern sie, bleibt der Abruf ein Erfolg, und im Protokoll steht nur die Art des Fehlers. Deshalb läuft die App auch, solange die SQL-Datei fehlt.
- **Nicht beim Verbinden selbst,** sonst dauert es länger. Sie kommen mit dem nächsten Abruf, frühestens nach 30 Minuten.

## Nicht dabei

- **Werte, die älter als 28 Tage sind.** Die Uhr ist neu, davor gibt es nichts. Garmin gibt die Tagesübersicht für bis zu ein Jahr her, das lässt sich also nachholen.
- **Summen der Schlafphasen.** Die App zeigt Phasen nur mit Uhrzeiten.
- **Body Battery und Stress je Stunde.**

## Was Leandro noch tun muss

1. Erledigt am 01.01.2027: sichern, dann `supabase/migrations/20270129000000_garmin_extras.sql` ausführen (`docs/supabase-einrichten.md`, Abschnitt 42).
2. Erledigt am 01.01.2027, noch einmal nötig, wenn Garmin Connect Blutsauerstoff oder VO₂max zeigt und die App nicht: `node garmin/probe.mjs` in PowerShell starten. Die Probe zeigt auch für diese Werte nur Feldnamen, nie eine Zahl. Steht bei einem Feld „fehlt“, obwohl Garmin Connect den Wert zeigt, stimmt der Feldname nicht.
3. Drei Tage mit Garmin Connect vergleichen.
