# Garmin: einrichten

Zuerst die Datenbank, dann der Wert in Vercel. Ohne den Wert zeigt die App nichts zu Garmin und fragt auch die Tabelle nicht ab.

## 1. Datenbank (Leandro)

[docs/supabase-einrichten.md](../docs/supabase-einrichten.md), Abschnitt 40: sichern, dann die SQL-Datei in `health-test`, danach in `health-echt`. Für Body Battery, Stress, Blutsauerstoff und VO₂max (2.8) ebenso Abschnitt 42.

## 2. Ein Wert für Vercel (Justin)

`GARMIN_SCHLUESSEL` verschlüsselt die Schlüssel für Garmin. Der Befehl erzeugt ihn in PowerShell und legt ihn in die Zwischenablage, ohne ihn anzuzeigen:

```powershell
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))" | Set-Clipboard
```

1. In Vercel unter Settings > Environment Variables einfügen, als „Sensitive“, für Production.
2. Für Preview den Befehl noch einmal ausführen und einen eigenen Wert eintragen.
3. Neu veröffentlichen, erst dann gilt er.

`CRON_SECRET` gibt es schon von der Erinnerung. Der tägliche Lauf (`/api/garmin`, 8:30 Uhr UTC) nutzt es mit.

**Einen neuen `GARMIN_SCHLUESSEL` nur im Notfall.** Danach lässt sich kein gespeicherter Schlüssel mehr öffnen, und jeder muss Garmin neu verbinden. Werte gehen dabei nicht verloren.

## 3. Verbinden

Konto > Deine Uhr > „Garmin“, dann den Schlüssel von Garmin einfügen und „Garmin verbinden“. Die App holt die letzten 28 Tage. Danach holt sie Neues beim Öffnen, höchstens alle 30 Minuten, und einmal am Tag von selbst.
