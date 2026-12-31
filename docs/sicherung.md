# Sicherung (Aufgabe 1.9)

Für Leandro. Der Gratis-Tarif von Supabase sichert nicht selbst. Deshalb holt ein Skript einmal pro Woche alle Werte aus `health-echt` und legt sie verschlüsselt auf Leandros PC ab.

- **Enthalten:** Tageswerte, Schlafphasen, Übertragungen, Tagebuch, Gewicht mit Umfängen und Fotos, gewählte Uhr, Uhrzeit der Erinnerung, Gewohnheiten mit ihren Haken, selbst angelegte Lebensmittel, Rezepte mit ihren Fotos, die Einkaufsliste, was gegessen und getrunken wurde mit den Tageszielen, Trainings mit Puls und Laufstrecken, eigene Trainingspläne und Trainingsziele, das Profil mit Benutzernamen und Bild, Zeitpunkt und Fassung der Einwilligung, dazu Kennung und E-Mail der Konten. Daten von beiden Personen.
- **Nicht enthalten:** Passwörter der Konten und Schlüssel, weder für den Kurzbefehl noch für den Lesezugang. Nach einem Verlust legt sie jeder neu an. Auch die Geräte für die Erinnerung fehlen, jedes wird neu eingeschaltet, und mit Garmin verbindet man sich neu. Einladungscodes fehlen ebenfalls, sonst gälte ein benutzter oder zurückgezogener nach dem Zurückspielen wieder.
- **Ohne das Passwort der Sicherung sind die Dateien wertlos, auch für uns.** Es gehört in den Passwortmanager, nicht nur auf diesen PC.

## Einrichten

1. Im Passwortmanager ein zufälliges Passwort mit mindestens 20 Zeichen erzeugen und speichern.
2. In PowerShell im Projektordner starten und die Fragen beantworten. Der Ordner für die Sicherungen liegt außerhalb des Repos, zum Beispiel `C:\Users\<Name>\Documents\Health-Tracker-Sicherungen`.

   ```powershell
   powershell -ExecutionPolicy Bypass -File supabase\sicherung.ps1 einrichten
   ```

   Windows verschlüsselt den Secret Key und das Passwort mit dem Benutzerkonto. Das schützt sie nur so gut wie die Windows-Anmeldung, also den PC sperren.
   Das Skript kopiert sich dabei nach `.health-tracker` im Benutzerordner. Der wöchentliche Lauf nutzt diese Kopie und hängt nicht davon ab, welcher Branch offen ist.
3. Einmal von Hand sichern:

   ```powershell
   powershell -ExecutionPolicy Bypass -File "$HOME\.health-tracker\sicherung.ps1"
   ```

4. Jeden Sonntag um 18 Uhr von selbst sichern. Ist der PC dann aus, holt Windows es nach. Schlägt es fehl, erscheint ein Hinweis auf dem Bildschirm. Einmal ausführen. Die mittlere Zeile entfernt die Zeitzone, sonst verschiebt sich die Uhrzeit im Sommer:

   ```powershell
   $t = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 18:00
   $t.StartBoundary = ([datetime] $t.StartBoundary).ToString("s")
   Register-ScheduledTask -TaskName "Health Tracker Sicherung" -Trigger $t -Action (New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-ExecutionPolicy Bypass -File `"$HOME\.health-tracker\sicherung.ps1`"") -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries)
   ```

**Neu einrichten** (Schritt 2), wenn sich der Secret Key, das Passwort oder das Skript ändert, danach `supabase\sicherung.ps1` auf dem Stand von `main` verwenden. Nach jedem neuen Einrichten eine Sicherung probeweise zurückspielen. Ältere Dateien brauchen weiter das alte Passwort, es bleibt also im Passwortmanager.

## Zurückspielen üben

In `health-test`, einmal vor dem Abhaken von 1.9. Das Skript überschreibt nie etwas und bricht ab, wenn das Ziel schon Daten enthält.

**Wohin die Zeilen gehören:** Das Skript ordnet sie den Konten im Ziel zu, in demselben Projekt nach der Kennung, in einem anderen nach der E-Mail-Adresse. In `health-test` braucht es deshalb Konten mit denselben Adressen. Wer im Ziel kein Konto hat, wird übersprungen und am Ende genannt. So kommt niemand zurück, der sein Konto gelöscht hat.

1. `health-test` leeren. **Vorher oben links prüfen, dass wirklich `health-test` ausgewählt ist:**

   `truncate public.daily_metrics, public.sync_runs, public.sleep_segments, public.entries, public.entry_fields, public.weight_profile, public.weight_entries, public.weight_photos, public.settings, public.habits, public.habit_checks, public.foods, public.food_log, public.workout_pulse, public.workout_routes, public.workouts, public.training_plans, public.training_goals, public.training_exercises, public.nutrition_goals, public.recipes, public.recipe_items, public.recipe_photos, public.shopping_items, public.health_values, public.health_requests, public.reminders, public.push_devices, public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items, public.consents, public.invite_codes;`
2. Zurückspielen, mit Adresse und Secret Key von `health-test`:

   ```powershell
   powershell -ExecutionPolicy Bypass -File supabase\sicherung.ps1 zurueckspielen -Datei "<Pfad zur .sicherung-Datei>"
   ```

   Bricht es mittendrin ab, denselben Befehl mit `-Ergaenzen` wiederholen.
3. Das Skript vergleicht die Anzahl der Zeilen selbst und zeigt sie an. Zusätzlich ein paar Werte im Table Editor ansehen.
4. **Danach `health-test` wieder leeren** wie in Schritt 1, dort sollen keine echten Werte bleiben.

## Im Ernstfall

- **Einzelne Werte in `health-echt` fehlen:** wie oben zurückspielen, mit `-Ergaenzen` und den Angaben von `health-echt`. Vorhandene Werte bleiben unverändert. Achtung: Absichtlich gelöschte Werte kommen dabei zurück. Freundschaften, Gruppen, Challenges und geteilte Kopien stehen nicht in der Sicherung, die stellt jeder selbst wieder her. Endet es mit `profiles: … nicht zurückgespielt`, hat inzwischen jemand anderes einen der Benutzernamen gewählt. Alles Übrige ist dann schon zurück, auch die anderen Profile, und die Person wählt in der App einen neuen Namen und ein neues Bild.
- **Das ganze Projekt ist weg.** Die Reihenfolge ist wichtig, sonst mischen sich alte und neue Werte:
  1. Neues Projekt anlegen und alle Tabellen erstellen ([supabase-einrichten.md](supabase-einrichten.md), Schritte 1, 2 und 6 bis 22, danach 23 bis 41 der Reihe nach. 26 bis 28 nur, wenn Freunde und Gruppen online sind, nach Schritt 11 zusätzlich `supabase/migrations/20261229000000_gewicht.sql`), aber den Server noch nicht verbinden.
  2. Konten anlegen ([anmeldung-einrichten.md](anmeldung-einrichten.md), Schritte 1 und 2).
  3. Zurückspielen. Das Skript ordnet jede Zeile über die E-Mail-Adresse dem neuen Konto zu. Nennt es am Ende Übersprungene, fehlt deren Konto: anlegen und mit `-Ergaenzen` wiederholen, außer die Person hat es gelöscht.
  4. Erst jetzt den Server verbinden und neue Schlüssel für den Kurzbefehl und den Lesezugang erzeugen.

## Löschen

Die App verspricht, dass Gelöschtes nach spätestens 30 Tagen auch aus den Sicherungen verschwunden ist. Dafür sorgt das Skript: Nach jeder gelungenen Sicherung löscht es im selben Ordner alle, die älter als 23 Tage sind. Eine Woche Abstand bis zur nächsten eingerechnet bleibt keine länger als 30 Tage. Scheitert eine Sicherung, löscht es nichts.

**Das hält nur, wenn:**

- die Sicherung wirklich jede Woche läuft. War der PC länger aus, zuerst von Hand sichern.
- es keine weiteren Kopien gibt. Liegt der Ordner in OneDrive, bleiben gelöschte Dateien dort im Online-Papierkorb. Dann einen Ordner außerhalb von OneDrive nehmen, dasselbe gilt für andere Programme, die ihn mitsichern.
- der wöchentliche Lauf die neue Fassung benutzt. Dafür nach dem Update einmal **neu einrichten** (oben, Schritt 2).

Soll etwas sofort weg: alle Dateien löschen, Papierkorb leeren, neu sichern.
