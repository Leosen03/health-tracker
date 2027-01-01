# Supabase einrichten (Aufgaben 0.3, 0.5 und 1.2)

Für Leandro. Passwörter und Schlüssel gehören in den Passwortmanager, nie in dieses Repo, in einen Chat oder in ein Gespräch mit Claude.

## 1. Zwei Projekte anlegen (0.3)

Auf [supabase.com/dashboard](https://supabase.com/dashboard) anmelden und zweimal „New project“ wählen:

| Einstellung | Testprojekt | Echte Daten |
|---|---|---|
| Name | `health-test` | `health-echt` |
| Tarif | Free | Free |
| Region | **Central EU (Frankfurt)** | **Central EU (Frankfurt)** |
| Data API | eingeschaltet | eingeschaltet |
| Passwort der Datenbank | erzeugen lassen und speichern | ein anderes erzeugen und speichern |

Nicht die allgemeine Region „Europe“ nehmen: Dazu gehören auch London und Zürich, also Orte außerhalb der EU. Die Region lässt sich später nicht ändern.

## 2. Tabellen anlegen (0.5)

In **beiden** Projekten: SQL Editor öffnen, den ganzen Inhalt von `supabase/migrations/20261222000000_empfang_stufe_0.sql` einfügen, „Run“.

Der SQL Editor vermerkt das nicht in der Liste der Migrationen. Falls wir später auf `supabase db push` umsteigen, tragen wir vorher jede so ausgeführte Datei nach:
`supabase migration repair --status applied 20261222000000 20261223000000 20261224000000 20261225000000 20261226000000 20261227000000 20261228000000 20261229000000 20261230000000 20261231000000 20270101000000 20270102000000 20270103000000`

## 3. Server verbinden

`SUPABASE_URL` ist die Adresse des Projekts in der Form `https://….supabase.co`, **ohne** `/rest/v1` am Ende.

Unter Settings > API Keys einen **Secret Key** anlegen. Er umgeht alle Zugriffsregeln und darf nur auf den Server. Supabase zeigt zuerst nur den Anfang: vor dem Kopieren auf das Augen-Symbol klicken. Vollständig sind es rund 41 Zeichen.

- **Lokal:** `.env.example` nach `.env.local` kopieren, Werte des Testprojekts eintragen.
- **Vercel (Justin):** `SUPABASE_URL` und `SUPABASE_SECRET_KEY` als geheime Variablen anlegen. „Preview“ bekommt das Testprojekt, „Production“ das Projekt mit echten Daten. Am besten zusammen an einem Rechner eintragen, statt Schlüssel zu verschicken. Danach neu veröffentlichen.

## 4. Schlüssel für den Kurzbefehl

**Mit Konto und nach Schritt 8:** auf der Seite „Konto“ erstellen und sperren. Der Rest dieses Schritts gilt nur vorher oder ohne Konto.

Wer sendet, erzeugt seinen Schlüssel selbst. Sobald es Konten gibt (1.3), immer mit der Kennung des eigenen Kontos aus Authentication > Users, sonst erscheinen die Werte in keinem Konto:

`node supabase/neuer-schluessel.mjs <Kennung des Kontos>`

In Stufe 0 gibt es noch keine Konten, dort entfällt die Kennung.

Der Schlüssel bleibt bei dieser Person. An Leandro geht nur die `insert`-Zeile, sie enthält die Prüfsumme und ist nicht geheim. Er führt sie im SQL Editor aus.

**Ersatz für einen verlorenen oder gesperrten Schlüssel:** Immer die bisherige Person-Kennung mitgeben, sonst entsteht eine neue Person und die alten Werte bleiben zurück. Sie steht in `select person_id, created_at, revoked_at from public.ingest_keys;`

`node supabase/neuer-schluessel.mjs <bisherige Person-Kennung>`

Sperren: `update public.ingest_keys set revoked_at = now() where key_hash = '…';`

## 5. Ausprobieren

Mit einem Schlüssel aus dem Testprojekt. In einem Fenster `npm run dev`, in einem zweiten (PowerShell):

```powershell
$key = Read-Host "Schlüssel"
curl.exe -i -H "Authorization: Bearer $key" -H "Content-Type: application/json" --data-binary "@contracts/fixtures/ingest-request.json" http://localhost:3000/api/ingest
```

Erwartet: `200` und `"acceptedCount":4`. Beim zweiten Mal bleiben es vier Zeilen in `daily_metrics`. Mit falschem Schlüssel: `401`.

## 6. Zugriffsrechte (1.2)

**Vorher sichern**, falls in `health-echt` schon echte Werte liegen: im Table Editor `daily_metrics`, `sync_runs` und `ingest_keys` als CSV exportieren und außerhalb des Repos ablegen.

Zuerst in `health-test`, danach in `health-echt`: SQL Editor öffnen, den ganzen Inhalt von `supabase/migrations/20261223000000_zugriffsrechte_stufe_1.sql` einfügen, „Run“. Bestehende Werte und Schlüssel bleiben unverändert, der Empfang läuft weiter.

Kontrolle, erwartet werden drei Zeilen mit `SELECT` und `{authenticated}`:

```sql
select tablename, cmd, roles from pg_policies where schemaname = 'public' order by tablename;
```

## 7. Anmeldung ohne Code (1.3)

Ab hier schützt nur noch das Passwort.

Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20261224000000_anmeldung_ohne_code.sql` im SQL Editor ausführen.

Kontrolle, erwartet werden `select auth.uid();` und nur bei `authenticated` ein `true`:

```sql
select prosrc, has_function_privilege('authenticated', oid, 'execute') as authenticated, has_function_privilege('anon', oid, 'execute') as anon from pg_proc where proname = 'current_person';
```

Außerdem unter Authentication > Multi-Factor nachsehen: „Limit duration of AAL1 sessions“ muss **aus** sein. Sonst meldet Supabase Konten, die noch eine Code-App haben, nach kurzer Zeit ab.

## 8. Schlüssel in der App verwalten (1.6)

**Vor dem Zusammenführen der App**, sonst zeigt die Seite „Konto“ nur eine Störung. Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20261225000000_schluessel_verwalten.sql` im SQL Editor ausführen.

Kontrolle, erwartet werden drei Zeilen mit `INSERT`, `SELECT` und `UPDATE`:

```sql
select cmd, roles from pg_policies where tablename = 'ingest_keys' order by cmd;
```

Danach erstellt und sperrt jeder seine Schlüssel auf der Seite „Konto“. `supabase/neuer-schluessel.mjs` braucht nur noch, wer ohne Konto testet.

Der Schlüssel aus Stufe 0 gehört seit dem 25.12.2026 zu Justins Konto, siehe „Nach Stufe 0“.

## 9. Herunterladen und Löschen (2.6)

**Vor dem Zusammenführen der App**, sonst melden „Daten herunterladen“ und „Endgültig löschen“ nur einen Fehler. Die übrige Seite läuft weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20261226000000_export_und_loeschen.sql` im SQL Editor ausführen. Es löscht nichts, es erlaubt nur das Löschen eigener Zeilen. Außerdem ersetzt es `save_ingest`, damit Löschen und Senden sich nicht überschneiden.

Kontrolle, erwartet werden vier Zeilen mit `{authenticated}`:

```sql
select tablename, roles from pg_policies where schemaname = 'public' and cmd = 'DELETE' order by tablename;
```

**Werte aus Stufe 0** gehören seit dem 25.12.2026 zu Justins Konto. Herunterladen und Löschen erfassen sie damit auch.

**Jede neue Tabelle mit persönlichen Daten** gehört in `export_my_data()` und `delete_my_data()`. Fehlt sie dort, scheitert `tests/unit/zugriffsrechte.test.ts`.

## 10. Tagebuch (3.1)

**Erst wenn Justin den Tabellen zugestimmt hat, und vor dem Zusammenführen der App**, sonst zeigt die Seite „Tagebuch“ nur eine Störung. Die übrige App läuft weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20261227000000_tagebuch.sql` im SQL Editor ausführen. Es ändert keine vorhandenen Werte.

Kontrolle, erwartet werden acht Zeilen, vier je Tabelle, alle mit `{authenticated}`:

```sql
select tablename, cmd, roles from pg_policies where tablename in ('entries', 'entry_fields') order by tablename, cmd;
```

**Danach die Sicherung neu einrichten** (`docs/sicherung.md`, Schritt 2). Der wöchentliche Lauf nutzt eine Kopie des Skripts, die alte Kopie kennt das Tagebuch nicht und ließe es stillschweigend aus.

## 11. Atemübung und Meditation (3.5)

**Erst wenn Justin den zwei neuen Spalten zugestimmt hat, und vor dem Zusammenführen der App**, sonst zeigt die Seite „Tagebuch“ nur eine Störung. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20261228000000_atemuebung.sql` im SQL Editor ausführen. Es ändert keine vorhandenen Einträge.

Kontrolle, erwartet werden vier Zeilen, je Spalte einmal `INSERT` und einmal `UPDATE`:

```sql
select column_name, privilege_type from information_schema.column_privileges
where table_name = 'entries' and grantee = 'authenticated' and column_name like '%_minutes' and privilege_type in ('INSERT', 'UPDATE') order by 1, 2;
```

Die Sicherung nimmt die Spalten von selbst mit und muss nicht neu eingerichtet werden.

## 12. Schlafphasen (1.5, Teil 2)

**In beiden Projekten am 25.12.2026 ausgeführt, nicht noch einmal ausführen.** Bei neuen Projekten, bevor die App Phasen annimmt. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20261230000000_schlafphasen.sql` im SQL Editor ausführen. Supabase warnt vor einer „destructive operation“: Gemeint ist die alte Fassung von `save_ingest`, die sofort durch die neue ersetzt wird. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `5`, `true`, `false`, `false`:

```sql
select pronargs, has_function_privilege('service_role', oid, 'execute') as server,
  has_function_privilege('authenticated', oid, 'execute') as konto, has_function_privilege('anon', oid, 'execute') as offen
from pg_proc where proname = 'save_ingest';
```

## 13. Lesezugang (1.12)

**In beiden Projekten am 25.12.2026 ausgeführt, nicht noch einmal ausführen.** Bei neuen Projekten vor dem Veröffentlichen der App, sonst zeigt die Seite „Konto“ nur eine Störung. Vorher sichern (`docs/sicherung.md`). Den ganzen Inhalt von `supabase/migrations/20261231000000_lesezugang.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `false`, `false`, `true`, `4`:

```sql
select has_function_privilege('service_role', oid, 'execute') as server,
  has_function_privilege('authenticated', oid, 'execute') as konto, has_function_privilege('anon', oid, 'execute') as offen,
  (select relrowsecurity from pg_class where oid = 'public.read_keys'::regclass) as regeln,
  (select count(*) from pg_policies where tablename = 'read_keys') as anzahl
from pg_proc where proname = 'read_values';
```

Die Sicherung lässt Leseschlüssel absichtlich aus und muss nicht neu eingerichtet werden.

## 14. Gewählte Uhr (1.13)

**In beiden Projekten am 25.12.2026 ausgeführt, nicht noch einmal ausführen.** Bei neuen Projekten vor dem Veröffentlichen der App, sonst zeigen „Konto“, „Schlaf“ und „Herz und Körper“ nur eine Störung, ohne Übertragung auch „Heute“. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270101000000_uhr.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `4`, `true`, `true`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.settings'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'settings') as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.settings%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.settings%' as loeschen;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlt darin die gewählte Uhr.

## 15. Gewohnheiten (3.2)

**In beiden Projekten am 25.12.2026 ausgeführt, nicht noch einmal ausführen.** Vor dem Veröffentlichen der App, sonst lässt sich die Seite „Gewohnheiten“ nicht laden. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270102000000_gewohnheiten.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `7`, `true`, `true`, `true`, `false`:

```sql
select (select count(*) from pg_class where oid in ('public.habits'::regclass, 'public.habit_checks'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('habits', 'habit_checks')) as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.habit_checks%public.settings%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.habit_checks%public.settings%' as loeschen,
  has_function_privilege('authenticated', 'public.my_habits()', 'execute') as konto,
  has_function_privilege('anon', 'public.my_habits()', 'execute') as offen;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin die Gewohnheiten.

## 16. Erinnerung (3.3)

**In `health-test` und `health-echt` am 25.12.2026 ausgeführt, nicht noch einmal ausführen.** In einem neuen Projekt vor dem Veröffentlichen der App, sonst lässt sich die Seite „Konto“ nicht anzeigen, sobald `MITTEILUNGEN_SCHLUESSEL` eingetragen ist (`mitteilungen/anleitung.md`). Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270103000000_mitteilungen.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `7`, `true`, `true`, `true`, `false`:

```sql
select (select count(*) from pg_class where oid in ('public.reminders'::regclass, 'public.push_devices'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('reminders', 'push_devices')) as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.push_devices%public.settings%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.push_devices%public.settings%' as loeschen,
  has_function_privilege('service_role', 'public.take_due_reminders(timestamptz)', 'execute') as server,
  has_function_privilege('authenticated', 'public.take_due_reminders(timestamptz)', 'execute') as konto;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlt darin die Uhrzeit der Erinnerung. Die Geräte bleiben absichtlich draußen.

## 17. Eigene Lebensmittel (5.1)

**In `health-test` und `health-echt` am 25.12.2026 ausgeführt, nicht noch einmal ausführen.** In einem neuen Projekt vor dem Veröffentlichen der App, sonst lässt sich die Seite „Ernährung“ nicht laden. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270104000000_lebensmittel.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `4`, `true`, `true`, `false`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.foods'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'foods') as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.foods%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.foods%' as loeschen,
  has_column_privilege('authenticated', 'public.foods', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.foods', 'person_id', 'update') as person;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin die eigenen Lebensmittel.

## 18. Alle Messwerte (1.5, Teil 3)

**In `health-test` und `health-echt` am 26.12.2026 ausgeführt, nicht noch einmal ausführen.** In einem neuen Projekt vor dem Veröffentlichen der App. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270105000000_alle_werte.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `4`, `true`, `true`, `true`, `false`, `false`:

```sql
select (select count(*) from pg_class where oid in ('public.health_values'::regclass, 'public.health_requests'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('health_values', 'health_requests')) as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.health_values%public.foods%public.settings%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.health_values%public.foods%public.settings%' as loeschen,
  has_function_privilege('service_role', 'public.save_health_values(text, text, text, date, text, jsonb)', 'execute') as server,
  has_function_privilege('authenticated', 'public.save_health_values(text, text, text, date, text, jsonb)', 'execute') as konto,
  has_table_privilege('anon', 'public.health_values', 'select') as offen;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin die neuen Werte.

## 19. Lesezugang auf alles (Ergänzung zu 1.12)

**Am 26.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert.** Nicht noch einmal ausführen. Vor dem Veröffentlichen der App, sonst antwortet der Lesezugang mit einer Störung. Die jetzige App läuft vorher und nachher weiter und gibt bis dahin nichts Zusätzliches heraus. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270106000000_lesezugang_alles.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `true`, `false`, `false`:

```sql
select pg_get_functiondef(oid) like '%public.entries%public.habit_checks%public.foods%public.reminders%' as alles,
  has_function_privilege('service_role', oid, 'execute') as server,
  has_function_privilege('authenticated', oid, 'execute') as konto, has_function_privilege('anon', oid, 'execute') as offen
from pg_proc where proname = 'read_values';
```

Neue Tabellen gibt es nicht, die Sicherung bleibt, wie sie ist.

## 20. Tagesprotokoll und Ziele (5.2)

**Am 26.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert.** Nicht noch einmal ausführen. Nach der Datei aus Abschnitt 19 und vor dem Veröffentlichen der App, sonst antwortet der Lesezugang mit einer Störung, und die Seite „Ernährung“ lässt sich nicht laden. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270107000000_tagesprotokoll.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `8`, `true`, `true`, `true`, `false`:

```sql
select (select count(*) from pg_class where oid in ('public.food_log'::regclass, 'public.nutrition_goals'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('food_log', 'nutrition_goals')) as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.health_values%public.food_log%public.nutrition_goals%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.health_values%public.food_log%public.nutrition_goals%' as loeschen,
  pg_get_functiondef('public.read_values(text, date, date)'::regprocedure) like '%public.health_values%public.food_log%public.nutrition_goals%' as lesezugang,
  has_column_privilege('authenticated', 'public.food_log', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.food_log', 'person_id', 'update')
    or has_column_privilege('authenticated', 'public.nutrition_goals', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.nutrition_goals', 'person_id', 'update') as person;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin das Tagesprotokoll und die Ziele.

## 21. Trainings (4.2)

**Am 26.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert.** Nicht noch einmal ausführen, nur den letzten Block, siehe unten. Erst nach der Datei aus Abschnitt 20 und vor dem Veröffentlichen der App. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270110000000_trainings.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `3`, `true`, `true`, `false`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.workouts'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'workouts') as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.food_log%public.workouts%public.nutrition_goals%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.food_log%public.workouts%public.nutrition_goals%' as loeschen,
  has_column_privilege('authenticated', 'public.workouts', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.workouts', 'name', 'update') as zu_viel;
```

**Reihenfolge:** Die Datei ergänzt „Herunterladen“ und „Löschen“ und lässt alles andere stehen, auch die Rezepte aus 5.3. Die Dateien zu Rezepten und Freigaben legen beide Funktionen dagegen ganz neu an. Läuft eine davon erst nach dieser Datei, fehlen dort die Trainings. Dann den letzten Block ab `do $do$` noch einmal ausführen und die Kontrolle wiederholen.

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin die Trainings.

## 22. Rezepte und Einkaufsliste (5.3)

**Am 26.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert.** Nicht noch einmal ausführen. Nach der Datei aus Abschnitt 20 und vor dem Veröffentlichen der App, sonst antwortet der Lesezugang mit einer Störung, und die Seite „Ernährung“ lässt sich nicht laden. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270108000000_rezepte.sql` im SQL Editor ausführen. Gespeicherte Werte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `3`, `12`, `true`, `true`, `true`, `true`, `true`, `false`:

```sql
select (select count(*) from pg_class where oid in ('public.recipes'::regclass, 'public.recipe_items'::regclass, 'public.shopping_items'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('recipes', 'recipe_items', 'shopping_items')) as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.nutrition_goals%public.recipes%public.recipe_items%public.shopping_items%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.recipe_items%public.recipes%public.shopping_items%' as loeschen,
  pg_get_functiondef('public.read_values(text, date, date)'::regprocedure) like '%public.nutrition_goals%public.recipe_items%public.recipes%public.shopping_items%' as lesezugang,
  has_function_privilege('authenticated', 'public.save_recipe(uuid, text, integer, jsonb)', 'execute') and not has_function_privilege('anon', 'public.save_recipe(uuid, text, integer, jsonb)', 'execute') as speichern,
  exists (select from information_schema.columns where table_schema = 'public' and table_name = 'food_log' and column_name = 'recipe_log') as protokoll,
  has_column_privilege('authenticated', 'public.recipes', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.recipes', 'person_id', 'update')
    or has_column_privilege('authenticated', 'public.recipe_items', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.recipe_items', 'person_id', 'update')
    or has_column_privilege('authenticated', 'public.shopping_items', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.shopping_items', 'person_id', 'update') as person;
```

**Lief Abschnitt 21 schon, gehört der letzte Block von `20270110000000_trainings.sql` ab `do $do$` in denselben Lauf,** direkt unter den Inhalt dieser Datei. Sie legt „Herunterladen“ und „Löschen“ neu an, ohne den Block fehlen dort die Trainings. Danach beide Kontrollen prüfen. So ist es in `health-echt` geschehen, und so gilt es auch für ein neues Projekt.

Vorher mit der bisher eingerichteten Sicherung sichern. Die neue Fassung kennt schon die Rezepte und bricht ab, solange es die Tabellen nicht gibt.

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin die Rezepte und die Einkaufsliste.

## 23. Freigaben (6.1)

**Am 26.12.2026 in `health-test` und nach dem vorgezogenen Angriffstest (6.2) auch in `health-echt` ausgeführt und kontrolliert, nicht noch einmal ausführen.** Nach den Dateien aus den Abschnitten 21 und 22 und vor dem Veröffentlichen der App, sonst lässt sich die Seite „Freigaben“ nicht laden. Vorher sichern (`docs/sicherung.md`). Den ganzen Inhalt von `supabase/migrations/20270109000000_freigaben.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert keine gespeicherten Werte.

**Direkt danach** den letzten Block von `20270110000000_trainings.sql` ab `do $do$` noch einmal ausführen und auch die Kontrolle aus Abschnitt 21 prüfen. Die Datei legt „Herunterladen“ und „Löschen“ neu an, ohne den Block fehlen dort die Trainings.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `4`, `3`, `true`, `true`, `true`, `false`, `0`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.shares'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'shares') as anzahl,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'daily_metrics') as tageswerte,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.shopping_items%public.settings%public.shares%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.shares%public.shopping_items%' as loeschen,
  has_function_privilege('authenticated', 'public.shared_values(date, date)', 'execute') and not has_function_privilege('anon', 'public.shared_values(date, date)', 'execute') as vergleich,
  has_column_privilege('authenticated', 'public.shares', 'person_id', 'insert') as person,
  (select count(*) from public.shares) as freigaben;
```

Freigaben stehen absichtlich nicht in der Sicherung. Die Datei aus Abschnitt 28 entfernt sie wieder, an ihre Stelle treten Gruppen.

## 24. Trainingspläne und Trainingsziele (4.1, 4.3)

**Am 27.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert, nicht noch einmal ausführen.** Nach den Dateien aus den Abschnitten 21 bis 23 und vor dem Veröffentlichen der App. Vorher mit der bisher eingerichteten Sicherung sichern (`docs/sicherung.md`). Den ganzen Inhalt von `supabase/migrations/20270111000000_trainingsplaene.sql` im SQL Editor ausführen. Die Datei legt zwei leere Tabellen an, erlaubt bei Trainings das dritte Ziel „Halten“ und ergänzt „Herunterladen“ und „Löschen“. Gespeicherte Werte ändert sie nicht.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `8`, `true`, `true`, `true`, `false`, `false`:

```sql
select (select count(*) from pg_class where oid in ('public.training_plans'::regclass, 'public.training_goals'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('training_plans', 'training_goals')) as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.workouts%' and pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.training_plans%public.training_goals%public.nutrition_goals%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.workouts%' and pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.training_plans%public.training_goals%public.nutrition_goals%' as loeschen,
  (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.workouts'::regclass and conname = 'workouts_goal_check') like '%keep%' as halten,
  has_table_privilege('anon', 'public.training_plans', 'select') or has_table_privilege('anon', 'public.training_goals', 'select') as ohne_anmeldung,
  has_column_privilege('authenticated', 'public.training_plans', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.training_plans', 'person_id', 'update')
    or has_column_privilege('authenticated', 'public.training_goals', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.training_goals', 'person_id', 'update') as person;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin die Pläne und Ziele. Die neue Fassung bricht ab, solange es die Tabellen nicht gibt.

**Wird eine ältere Datei, die „Herunterladen“ oder „Löschen“ neu anlegt, später noch einmal ausgeführt,** danach den letzten Block dieser Datei ab `do $do$` wiederholen.

## 25. Eigene Übungen und Startseite (4.5, 1.14)

**Am 27.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert, nicht noch einmal ausführen.** Nach der Datei aus Abschnitt 24 und vor dem Veröffentlichen der App. Vorher mit der bisher eingerichteten Sicherung sichern (`docs/sicherung.md`). Den ganzen Inhalt von `supabase/migrations/20270112000000_eigene_uebungen_startseite.sql` im SQL Editor ausführen. Die Datei legt eine leere Tabelle an, ergänzt `settings` um die Spalte `home` und ergänzt „Herunterladen“ und „Löschen“. Die Uhr darf danach leer sein. Gespeicherte Werte ändert sie nicht.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `4`, `true`, `true`, `true`, `YES`, `false`, `false`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.training_exercises'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'training_exercises') as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.training_goals%public.training_exercises%public.nutrition_goals%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.training_goals%public.training_exercises%public.nutrition_goals%' as loeschen,
  has_column_privilege('authenticated', 'public.settings', 'home', 'insert') and has_column_privilege('authenticated', 'public.settings', 'home', 'update') as startseite,
  (select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'settings' and column_name = 'watch') as uhr_darf_fehlen,
  has_table_privilege('anon', 'public.training_exercises', 'select') as ohne_anmeldung,
  has_column_privilege('authenticated', 'public.training_exercises', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.training_exercises', 'person_id', 'update')
    or has_column_privilege('authenticated', 'public.training_exercises', 'key', 'update') as person;
```

Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin die eigenen Übungen. Die neue Fassung bricht ab, solange es die Tabelle nicht gibt.

**Wird eine ältere Datei, die „Herunterladen“ oder „Löschen“ neu anlegt, später noch einmal ausgeführt,** danach den letzten Block dieser Datei ab `do $do$` wiederholen.

## 26. Freunde (6.7 bis 6.9)

**Am 27.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert, nicht noch einmal ausführen.** Nach den Dateien aus den Abschnitten 21 bis 25 und vor dem Veröffentlichen der App, sonst lassen sich „Profil“ und „Freunde“ nicht laden. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270113000000_freunde.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert keine gespeicherten Werte.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `0`, `false`, `8`, `true`, `true`, `true`, `false`:

```sql
select (select count(*) from pg_class where oid in ('public.profiles'::regclass, 'public.friendships'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('profiles', 'friendships')) as anzahl,
  (select bool_or(has_any_column_privilege(r, t, 'select, insert, update') or has_table_privilege(r, t, 'delete, truncate'))
    from unnest(array['anon', 'authenticated']) r, unnest(array['public.profiles', 'public.friendships']) t) as offen,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and proconfig = array['search_path=""']
    and proname in ('my_circle', 'set_username', 'set_picture', 'picture_of', 'search_people', 'request_friend', 'answer_friend', 'remove_friend')
    and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) as funktionen,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.my_circle()%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.set_username(null)%' as loeschen,
  has_table_privilege('service_role', 'public.profiles', 'select') and has_table_privilege('service_role', 'public.profiles', 'insert') as sicherung,
  has_table_privilege('service_role', 'public.friendships', 'select') as freundschaften;
```

`offen` muss `false` sein: Angemeldete kommen nur über die acht Funktionen an diese Tabellen.

**In einem neuen Projekt kommen zuletzt diese Datei und danach die aus den Abschnitten 27 bis 29.** In 27 steht auch, was zu tun ist, wenn eine ältere Datei später noch einmal gelaufen ist.

Vorher mit der bisher eingerichteten Sicherung sichern. Die neue Fassung kennt schon die Profile und bricht ab, solange es die Tabelle nicht gibt. Danach die Sicherung auf dem PC neu einrichten, sonst fehlen darin Benutzernamen und Bilder. Seit 6.14 kennt sie auch die Einwilligungen und läuft erst, wenn die Datei aus Abschnitt 29 ausgeführt ist. Freundschaften stehen absichtlich nicht darin.

## 27. Gruppen und Vergleich (6.10, 6.12)

**Am 27.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert, nicht noch einmal ausführen.** Nach der Datei aus Abschnitt 26 und vor dem Veröffentlichen der App, sonst lassen sich Gruppen und ihr Vergleich nicht laden. Ohne Abschnitt 26 bricht sie ab und ändert nichts. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270114000000_gruppen.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert keine gespeicherten Werte.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `0`, `false`, `10`, `1`, `true`, `true`:

```sql
select (select count(*) from pg_class where oid in ('public.groups'::regclass, 'public.group_members'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('groups', 'group_members')) as anzahl,
  (select bool_or(has_any_column_privilege(r, t, 'select, insert, update') or has_table_privilege(r, t, 'delete, truncate'))
    from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['public.groups', 'public.group_members']) t) as offen,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and proconfig = array['search_path=""']
    and proname in ('my_circle', 'set_username', 'picture_of', 'create_group', 'invite_to_group', 'answer_invite', 'leave_group', 'remove_member', 'rename_group', 'compare_group')
    and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) as funktionen,
  (select count(*) from pg_trigger where tgrelid = 'public.group_members'::regclass and tgname = 'drop_empty_group' and tgenabled = 'O') as aufraeumen,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like all (array['%public.workouts%', '%public.training_plans%', '%public.training_exercises%', '%public.my_circle()%', '%''invitations''%']) as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like all (array['%public.workouts%', '%public.training_plans%', '%public.training_exercises%', '%public.set_username(null)%'])
    and pg_get_functiondef('public.set_username(text)'::regprocedure) like '%public.groups%' as loeschen;
```

`offen` muss `false` sein: An diese Tabellen kommt man nur über die Funktionen, auch der Server hat keine Rechte.

**In einem neuen Projekt kommen danach nur noch die Dateien aus den Abschnitten 28 und 29.** Die Dateien aus den Abschnitten 22 und 23 legen „Herunterladen“ und „Löschen“ neu an, danach fehlten dort Trainings, Trainingspläne, eigene Übungen, Profil, Freunde, Gruppen, Einwilligung und Einladungscodes. Ist das doch passiert, die letzten Blöcke ab `do $do$` aus `20270110000000_trainings.sql`, `20270111000000_trainingsplaene.sql`, `20270112000000_eigene_uebungen_startseite.sql`, `20270113000000_freunde.sql`, `20270114000000_gruppen.sql` und, falls Abschnitt 29 schon erledigt ist, `20270116000000_zugang.sql` in dieser Reihenfolge noch einmal ausführen. Lief die aus Abschnitt 28 schon einmal, sie zum Schluss ganz wiederholen. Alle lassen sich gefahrlos wiederholen.

**Gleichzeitige Zugriffe, am 28.12.2026 in `health-test` ausprobiert.** Zwei SQL-Fenster, erfundene Personen, danach gelöscht. Das erste Fenster hielt seinen Befehl jeweils 12 bis 15 Sekunden offen, das zweite wartete so lange:

| Zuerst | Währenddessen | Ergebnis |
|---|---|---|
| X fragt Y an: `asked` | Y fragt X an: `friends` | Eine angenommene Freundschaft |
| X fragt Z an: `asked` | Z löscht alle Daten | Profil und Anfrage sind weg |
| Z löscht alle Daten | Y fragt Z an: `gone` | Keine Anfrage gespeichert |

An der Sicherung ändert sich nichts. Gruppen stehen absichtlich nicht darin, sonst machte das Zurückspielen einen Austritt rückgängig.

## Nach Stufe 0

**Erledigt am 25.12.2026 in `health-echt`.** Justins Schlüssel, die Werte und die Übertragungen aus Stufe 0 gehören jetzt zu Justins Konto. Sie wurden übernommen und nicht gelöscht.

**In `health-echt` nie `truncate` ausführen.** Dort liegen ab jetzt echte Werte. Der Löschbefehl, der hier stand, ist deshalb entfernt.

Kontrolle, jede Zeile muss die richtige E-Mail zeigen:

`select left(k.key_hash, 8) as schluessel, k.revoked_at, u.email from public.ingest_keys k left join auth.users u on u.id = k.person_id;`

Neue Schlüssel entstehen auf der Seite „Konto“ und gehören dort von Anfang an zum richtigen Konto.

## 28. Alte Freigaben entfernen (6.13)

**Am 27.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert, nachdem die neue App online war. Nicht noch einmal nötig.** Die App von vor den Gruppen braucht Tabelle und Funktion noch. Auf diesen alten Stand lässt sich deshalb nicht mehr einfach zurückgehen.

Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270115000000_freigaben_entfallen.sql` im SQL Editor ausführen. Supabase warnt dabei vor dem Löschen. Gelöscht werden die Tabelle `shares` mit den alten Schaltern, die Funktion `shared_values` und eine Zugriffsregel. Gesundheitswerte ändert die Datei nicht.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `true`, `2`, `true`, `true`:

```sql
select to_regclass('public.shares') is null as tabelle,
  to_regprocedure('public.shared_values(date, date)') is null as funktion,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'daily_metrics') as tageswerte,
  pg_get_functiondef('public.export_my_data()'::regprocedure) not like '%shares%' and pg_get_functiondef('public.export_my_data()'::regprocedure) like '%''invitations''%' as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) not like '%shares%' and pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.set_username(null)%' as loeschen;
```

## 29. Zugang mit Einladungscode (6.14)

**Am 28.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert.** Nach der Datei aus Abschnitt 27 und bevor auf dem Server `REGISTRIERUNG` gesetzt wird. Ab dann fragt die App zuerst nach der Einwilligung, und ohne diese Datei lässt sie sich nicht speichern: Dann käme niemand mehr an seine Werte. Solange `REGISTRIERUNG` leer ist, läuft die App auch ohne die Datei. Ob die Datei aus Abschnitt 28 vorher oder nachher läuft, ist egal, das Ergebnis ist dasselbe. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270116000000_zugang.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert keine gespeicherten Werte.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `6`, `false`, `2`, `true`, `1`, `true`, `true`, `true`:

```sql
select (select count(*) from pg_class where oid in ('public.invite_codes'::regclass, 'public.consents'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('invite_codes', 'consents')) as anzahl,
  (select bool_or(has_column_privilege('anon', attrelid, attnum, 'select, insert, update') or has_table_privilege('anon', attrelid, 'delete, truncate')
      or has_column_privilege('authenticated', attrelid, attnum, 'update') or has_table_privilege('authenticated', attrelid, 'truncate')
      or attname not in ('code_hash', 'version') and has_column_privilege('authenticated', attrelid, attnum, 'insert')
      or attrelid = 'public.invite_codes'::regclass and (has_column_privilege('service_role', attrelid, attnum, 'select, insert, update') or has_table_privilege('service_role', attrelid, 'delete, truncate')))
    from pg_attribute where attrelid in ('public.invite_codes'::regclass, 'public.consents'::regclass) and attnum > 0) as offen,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and proconfig = array['search_path=""'] and proname in ('redeem_invite_code', 'release_invite_code')
    and has_function_privilege('service_role', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) as funktionen,
  (select has_table_privilege(proowner, 'auth.users', 'select') and (rolsuper or rolbypassrls) from pg_proc join pg_roles on pg_roles.oid = proowner
    where pg_proc.oid = 'public.redeem_invite_code(text)'::regprocedure) as konten,
  (select count(*) from pg_trigger where tgrelid = 'public.invite_codes'::regclass and tgname = 'limit_open_invite_codes' and tgenabled = 'O') as grenze,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like all (array['%public.workouts%', '%public.training_plans%', '%public.training_exercises%', '%public.my_circle()%', '%''invitations''%', '%public.consents%', '%public.invite_codes%']) as herunterladen,
  pg_get_functiondef('public.delete_my_data()'::regprocedure) like all (array['%public.workouts%', '%public.training_plans%', '%public.training_exercises%', '%public.set_username(null)%', '%public.consents%', '%public.invite_codes%']) as loeschen,
  has_table_privilege('service_role', 'public.consents', 'select') and has_table_privilege('service_role', 'public.consents', 'insert') as sicherung;
```

`offen` muss `false` sein: Angemeldete geben nur Prüfsumme oder Fassung an, den Rest legt die Datenbank fest, und an die Codes kommt der Server nur über die zwei Funktionen. `konten` muss `true` sein, sonst zählt die Datenbank die Konten nicht, und die Grenze von 20 gilt nicht.

**Vor dem ersten Einladungscode muss auch die Datei aus Abschnitt 28 gelaufen sein.** Sonst sähe ein neues Konto, was die alten Freigaben noch öffnen. Bis dahin bleibt `REGISTRIERUNG` in „Production“ leer (`docs/anmeldung-einrichten.md`, Schritt 5).

Vorher mit der bisher eingerichteten Sicherung sichern. Die neue Fassung kennt schon die Einwilligungen und bricht ab, solange es die Tabelle nicht gibt. Danach die Sicherung auf dem PC neu einrichten, sonst fehlt darin, wer wann welcher Fassung zugestimmt hat. Einladungscodes stehen absichtlich nicht darin, sonst machte das Zurückspielen einen benutzten oder zurückgezogenen wieder gültig.

## 30. Konto löschen (6.15)

**Am 28.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert.** Setzt Abschnitt 29 voraus. Bis dahin meldet „Konto löschen“ in der App einen Fehler und löscht nichts, alles andere läuft normal. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`.

**1. Vorabfrage.** Erwartet wird überall `0`:

```sql
select c.relname as tabelle, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I t where not exists (select from auth.users u where u.id = t.person_id)', c.relname), false, true, '')))[1]::text::int as ohne_konto
from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'person_id'
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by ohne_konto desc, tabelle;
```

Steht irgendwo mehr als `0`, gehören dort Zeilen zu keinem Konto, etwa von früher gelöschten Testkonten. Erst klären, ob sie weg dürfen. In `health-test` waren es zwei Sende-Schlüssel aus Stufe 0 ohne Werte: Sie hängen jetzt gesperrt an einem Testkonto. Die Datei bricht sonst ab, nennt die Tabellen und ändert nichts.

**2. Ausführen.** Den ganzen Inhalt von `supabase/migrations/20270117000000_konto_loeschen.sql` im SQL Editor. Sie löscht keine Zeile und ändert keinen Wert. Ab jetzt hängt jede Zeile am Konto ihrer Person: **Wer im Dashboard ein Konto löscht, löscht damit auch alle Daten dieser Person.**

**3. Kontrolle.** Erwartet wird genau eine Zeile mit `30`, `0`, `2`, `true`, `0`, `flow_state, refresh_tokens`:

```sql
select (select count(*) from pg_constraint where connamespace = 'public'::regnamespace and contype = 'f' and confrelid = 'auth.users'::regclass and confdeltype = 'c' and convalidated) as am_konto,
  (select count(*) from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'person_id' where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    and not exists (select from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and f.confdeltype = 'c' and f.conkey = array[a.attnum])) as ohne,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and proconfig = array['search_path=""'] and proname in ('current_person', 'delete_my_account')
    and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('service_role', oid, 'execute')) as funktionen,
  (select bool_and(has_table_privilege(proowner, t, 'select') and has_table_privilege(proowner, t, 'delete') and (rolsuper or rolbypassrls))
    from pg_proc join pg_roles on pg_roles.oid = proowner, unnest(array['auth.users', 'auth.refresh_tokens', 'auth.flow_state', 'auth.audit_log_entries']) t
    where pg_proc.oid = 'public.delete_my_account()'::regprocedure) as rechte,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and regexp_replace(prosrc, '(\(select |:= )public\.current_person\(\)', '', 'g') ~ 'current_person\(') as je_zeile,
  (select string_agg(distinct c.relname, ', ' order by c.relname) from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' where c.relnamespace = 'auth'::regnamespace and c.relkind in ('r', 'p')
    and not exists (select from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and f.confrelid = 'auth.users'::regclass and f.conkey = array[a.attnum])) as anmeldung;
```

Nennt `anmeldung` weitere Tabellen, bliebe dort nach dem Löschen etwas stehen. Dann `REGISTRIERUNG` geschlossen lassen und die Funktion zuerst ergänzen.

**4. In `health-test` wirklich ausprobieren.** Ein Testkonto anlegen, Werte eintragen, einer Gruppe beitreten, Kennung (Authentication > Users) notieren, in der App löschen. Danach hier Kennung und E-Mail einsetzen, erwartet wird `keine`:

```sql
select coalesce(string_agg(tabelle || '=' || zeilen, ', ' order by tabelle) filter (where zeilen > 0), 'keine') as reste from (
  select n.nspname || '.' || c.relname as tabelle, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I t where strpos(t::text, %L) > 0 or strpos(t::text, %L) > 0', n.nspname, c.relname, '<Kennung>', '<E-Mail>'), false, true, '')))[1]::text::int as zeilen
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'auth') and c.relkind in ('r', 'p')) t;
```

**Jemand kann sein Konto nicht selbst löschen**, etwa weil das Passwort weg ist: Zuerst sicher sein, dass die Bitte wirklich von dieser Person kommt. Dann beide Befehle zusammen im SQL Editor ausführen. Nicht das Dashboard nehmen: Es scheitert, wenn die Person in einer Gruppe ist, und lässt sonst Reste im Protokoll der Anmeldung.

```sql
select set_config('request.jwt.claims', '{"sub":"<Kennung des Kontos>"}', true); select public.delete_my_account();
```

**Erst danach zusagen, dass gelöscht ist:** Die Abfrage aus Schritt 4 muss mit Kennung und E-Mail `keine` zeigen. Bei einer falschen Kennung meldet der SQL Editor sonst Erfolg, obwohl nichts gelöscht wurde.

## 31. Einladen und Grenzen (6.16)

**Am 28.12.2026 in `health-test` und `health-echt` ausgeführt und kontrolliert.** In `health-echt` dürfen seitdem Leandro und Justin einladen, in `health-test` noch niemand. In `health-test` hat eine Probe mit einem erfundenen Konto bestätigt: Ohne Recht geht kein Code, niemand berechtigt sich selbst, die Grenzen für Gruppen und Fotos greifen, und nach dem Löschen des Kontos bleibt keine Zeile zurück. Setzt Abschnitt 30 voraus. Die App läuft vorher und nachher. Solange `REGISTRIERUNG` nicht auf `offen` steht, fragt sie gar nicht, wer einladen darf. Zuerst in `health-test`, danach in `health-echt`.

**1. Ausführen.** Den ganzen Inhalt von `supabase/migrations/20270118000000_grenzen.sql` im SQL Editor. Sie löscht keine Zeile und ändert keinen Wert.

| Grenze | Höchstens | Meldung der Datenbank |
|---|---|---|
| Gruppen je Person | 10 | `HT001` |
| Offene Einladungen in Gruppen, die eine Person verschickt hat | 20 | `HT002` |
| Fotos im Gewicht-Tracker und, sobald Abschnitt 36 ausgeführt ist, bei den Rezepten zusammen je Person, nicht beim Zurückspielen einer Sicherung | 20 MB, etwa 150 Fotos | `HT003` |

Wer schon darüber liegt, behält alles.

**2. Kontrolle.** Erwartet wird genau eine Zeile mit `true`, `true`, `2`, `true`:

```sql
select (select prosecdef and proconfig = array['search_path=""'] and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('service_role', oid, 'execute')
    and has_table_privilege(proowner, 'auth.users', 'select') from pg_proc where oid = 'public.may_invite()'::regprocedure) as funktion,
  (select count(*) = 1 and bool_and(with_check like '%current_person()%' and with_check like '%may_invite()%') from pg_policies where schemaname = 'public' and tablename = 'invite_codes' and cmd in ('INSERT', 'ALL')) as regel,
  (select count(*) from pg_trigger where tgenabled = 'O' and (tgrelid, tgname) in (('public.group_members'::regclass, 'limit_groups'), ('public.weight_photos'::regclass, 'limit_photos'))) as grenzen,
  not has_table_privilege('authenticated', 'auth.users', 'update') as konten_zu;
```

**3. Eintragen, wer einladen darf.** Nur Leandro und Justin. Ohne diesen Schritt darf es niemand. Die Kennungen stehen unter Authentication > Users und kommen nie ins Repo:

```sql
update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"einladen": true}' where id in ('<Kennung Leandro>', '<Kennung Justin>');
```

Nachsehen geht mit der folgenden Abfrage. Wegnehmen: denselben Befehl mit `raw_app_meta_data - 'einladen'` statt des Teils nach dem Gleichheitszeichen. Neue Codes gehen dann sofort nicht mehr, schon erstellte gelten bis zu sieben Tage weiter. Deshalb dazu: `delete from public.invite_codes where person_id = '<Kennung>' and used_at is null;` Eine Person kann diesen Vermerk nicht selbst ändern.

```sql
select id, raw_app_meta_data -> 'einladen' as darf_einladen from auth.users order by created_at;
```

**Speicher im Blick behalten.** Der Gratis-Tarif hat 500 MB für alle zusammen. Gemessen am 28.12.2026: Ein Foto belegt im Schnitt rund 0,13 MB, die Uhr mit stündlichen Werten, Schlaf und Übertragungen rund 20 MB je Person und Jahr. Zwanzig Konten mit vollem Fotoplatz wären allein 400 MB, die Grenze verhindert also nur, dass ein einzelnes Konto alles füllt. Einmal im Monat nachsehen, ab 400 MB gemeinsam entscheiden:

```sql
select pg_size_pretty(pg_database_size(current_database())) as gesamt, (select pg_size_pretty(sum(octet_length(content))::bigint) from public.weight_photos) as fotos, (select count(*) from auth.users) as konten;
```

## 32. Name des Getränks (U4)

**Am 30.12.2026 in `health-test` und, nach einer Sicherung, in `health-echt` ausgeführt und kontrolliert.** Vor dem Veröffentlichen des neuen Tagebuchs ausführen, sonst lässt es sich nicht anzeigen. Die bisherige App läuft vorher und nachher. Zuerst in `health-test`, danach in `health-echt`, dort nach einer Sicherung.

**1. Ausführen.** Den ganzen Inhalt von `supabase/migrations/20270119000000_getraenke.sql` im SQL Editor. Die Datei ergänzt eine freiwillige Spalte in `entries` und ein Feld im Lesezugang. Sie löscht keine Zeile und ändert keinen Wert, ein zweiter Lauf schadet nicht.

**2. Kontrolle.** Erwartet wird genau eine Zeile mit dreimal `true`:

```sql
select (select is_nullable = 'YES' and data_type = 'text' from information_schema.columns where table_schema = 'public' and table_name = 'entries' and column_name = 'drink') as spalte,
  has_column_privilege('authenticated', 'public.entries', 'drink', 'insert') and has_column_privilege('authenticated', 'public.entries', 'drink', 'update') and not has_column_privilege('anon', 'public.entries', 'drink', 'select') as rechte,
  pg_get_functiondef('public.read_values(text, date, date)'::regprocedure) like '%''drink'', drink,%' as lesezugang;
```

## 33. Mahlzeiten (U6)

**Am 30.12.2026 in `health-test` und, nach einer Sicherung, in `health-echt` ausgeführt und kontrolliert.** Vor dem Veröffentlichen der App, sonst lässt sich die Seite „Ernährung“ nicht laden. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270120000000_mahlzeiten.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert keinen gespeicherten Eintrag. Bisherige Einträge haben keine Mahlzeit, die App ordnet sie nach Uhrzeit zu.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `true`, `false`, `true`:

```sql
select (select count(*) = 1 from pg_constraint where conrelid = 'public.food_log'::regclass and conname = 'food_log_meal' and convalidated) as werte,
  has_column_privilege('authenticated', 'public.food_log', 'meal', 'insert') as eintragen,
  has_column_privilege('authenticated', 'public.food_log', 'meal', 'update') or has_column_privilege('anon', 'public.food_log', 'meal', 'select, insert, update')
    or has_column_privilege('authenticated', 'public.food_log', 'person_id', 'insert') as offen,
  pg_get_functiondef('public.read_values(text, date, date)'::regprocedure) like '%''meal'', meal, ''recipe'', recipe,%' as lesezugang;
```

Herunterladen, Löschen und die Sicherung kennen die ganze Zeile und brauchen keine Änderung.

## 34. Angaben zum Rezept (U8)

**Am 30.12.2026 in `health-test` und, nach einer Sicherung, in `health-echt` ausgeführt und kontrolliert.** Nach Abschnitt 33 und vor dem Veröffentlichen der App, sonst lässt sich die Seite „Ernährung“ nicht laden. Die jetzige App läuft vorher und nachher weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270121000000_rezeptangaben.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert kein gespeichertes Rezept, bisherige haben einfach keine Angaben. Die Funktion `save_recipe` gibt es danach zweimal: mit vier Angaben für die bisherige App, mit sieben für die neue.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `true`, `false`, `true`, `true`:

```sql
select (select count(*) = 2 from pg_constraint where conrelid = 'public.recipes'::regclass and conname in ('recipes_meal', 'recipes_minutes') and convalidated) as werte,
  has_column_privilege('authenticated', 'public.recipes', 'meal', 'update') and has_column_privilege('authenticated', 'public.recipes', 'minutes', 'update')
    and has_column_privilege('authenticated', 'public.recipes', 'vegetarian', 'update') as aendern,
  has_column_privilege('anon', 'public.recipes', 'meal', 'select, insert, update') or has_column_privilege('authenticated', 'public.recipes', 'person_id', 'insert, update')
    or has_function_privilege('anon', 'public.save_recipe(uuid, text, integer, jsonb, text, integer, boolean)', 'execute') as offen,
  has_function_privilege('authenticated', 'public.save_recipe(uuid, text, integer, jsonb)', 'execute')
    and has_function_privilege('authenticated', 'public.save_recipe(uuid, text, integer, jsonb, text, integer, boolean)', 'execute') as speichern,
  pg_get_functiondef('public.read_values(text, date, date)'::regprocedure) like '%''portions'', portions, ''meal'', meal, ''minutes'', minutes, ''vegetarian'', vegetarian,%' as lesezugang;
```

Herunterladen, Löschen und die Sicherung kennen die ganze Zeile und brauchen keine Änderung.

## 35. Strecke eines Laufs (U12)

**Am 30.12.2026 in `health-test` und, nach einer Sicherung, in `health-echt` ausgeführt und kontrolliert.** Muss vor dem Veröffentlichen der neuen App laufen, sonst kann sie weder Trainings noch Läufe laden und speichern. Die alte App läuft danach unverändert weiter. Zuerst in `health-test`, danach in `health-echt`, dort nach einer Sicherung.

**1. Ausführen.** Den ganzen Inhalt von `supabase/migrations/20270122000000_strecke.sql` im SQL Editor. Es kommt nur eine leere Spalte dazu, kein Wert ändert sich. Ein zweites Ausführen bricht mit „already exists“ ab und ändert nichts.

**2. Kontrolle.** Erwartet wird genau eine Zeile mit `true`, `true`, `true`:

```sql
select (select data_type = 'integer' and is_nullable = 'YES' from information_schema.columns where table_schema = 'public' and table_name = 'workouts' and column_name = 'distance_m') as spalte,
  exists (select from pg_constraint where conrelid = 'public.workouts'::regclass and conname = 'workouts_distance' and convalidated) as grenzen,
  has_column_privilege('authenticated', 'public.workouts', 'distance_m', 'insert') and not has_column_privilege('authenticated', 'public.workouts', 'distance_m', 'update') and not has_column_privilege('anon', 'public.workouts', 'distance_m', 'select') as rechte;
```

## 36. Rezeptfotos (U14)

**Am 30.12.2026 in `health-test` und, nach einer Sicherung, in `health-echt` ausgeführt und kontrolliert.** Nach Abschnitt 34 und vor dem Veröffentlichen der App, sonst lässt sich die Seite „Rezepte“ nicht laden. Die jetzige App läuft vorher und nachher weiter. Vor oder nach der Datei für die Challenges ist egal. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270123000000_rezeptfotos.sql` im SQL Editor ausführen. Die Datei löscht nichts, ändert kein gespeichertes Rezept und lässt sich wiederholen. Wer Abschnitt 31 noch einmal ausführt, führt danach auch diese noch einmal aus, sonst zählen die Rezeptfotos nicht mehr zu den 20 MB.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `3`, `false`, `true`, `true`, `true`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.recipe_photos'::regclass) as regeln_an,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'recipe_photos' and coalesce(qual, with_check) like '%current_person()%') as regeln,
  has_table_privilege('anon', 'public.recipe_photos', 'select, insert, update, delete') or has_any_column_privilege('authenticated', 'public.recipe_photos', 'update')
    or has_column_privilege('authenticated', 'public.recipe_photos', 'person_id', 'insert') or has_function_privilege('anon', 'public.save_recipe_photo(uuid, uuid, text)', 'execute') as offen,
  has_function_privilege('authenticated', 'public.save_recipe_photo(uuid, uuid, text)', 'execute') as speichern,
  pg_get_functiondef('public.limit_photos()'::regprocedure) like '%public.weight_photos%public.recipe_photos%'
    and (select count(*) = 2 from pg_trigger where tgname = 'limit_photos' and tgenabled = 'O' and tgrelid in ('public.weight_photos'::regclass, 'public.recipe_photos'::regclass)) as grenze,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.recipe_photos%' and pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.recipe_photos%' as herunterladen_loeschen;
```

Danach die Sicherung einmal neu einrichten (`docs/sicherung.md`, Schritt 2), wenn die App online ist. Die bisherige Kopie des Skripts kennt die Tabelle nicht und ließe die Fotos weg. Umgekehrt bricht das neue Skript ab, solange es die Tabelle in `health-echt` nicht gibt. Der Lesezugang gibt keine Fotos heraus.

Der Speicher für alle Fotos zusammen, statt der Abfrage in Abschnitt 31:

```sql
select pg_size_pretty(pg_database_size(current_database())) as gesamt, (select pg_size_pretty(sum(size)::bigint) from (
    select octet_length(content) as size from public.weight_photos union all select octet_length(content) from public.recipe_photos) fotos) as fotos, (select count(*) from auth.users) as konten;
```

## 37. Challenges (6.4)

**In `health-test` und `health-echt` am 30.12.2026 ausgeführt, nicht noch einmal ausführen.** Nach den Dateien aus den Abschnitten 27 und 31 und vor dem Veröffentlichen der App, sonst steht unter „Wir“ bei den Challenges „Gerade nicht erreichbar“. Alles andere läuft ohne sie weiter, und die jetzige App läuft vorher und nachher. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270124000000_challenges.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert keine gespeicherten Werte. Den Abschnitten 32 bis 36 greift sie nicht vor.

Kontrolle, erwartet wird genau eine Zeile mit `2`, `0`, `false`, `4`, `true`:

```sql
select (select count(*) from pg_class where oid in ('public.challenges'::regclass, 'public.challenge_people'::regclass) and relrowsecurity) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('challenges', 'challenge_people')) as anzahl,
  (select bool_or(has_any_column_privilege(r, t, 'select, insert, update') or has_table_privilege(r, t, 'delete, truncate'))
    from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['public.challenges', 'public.challenge_people']) t) as offen,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and proconfig = array['search_path=""']
    and proname in ('my_challenges', 'create_challenge', 'join_challenge', 'delete_challenge')
    and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) as funktionen,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.my_challenges()%' as herunterladen;
```

In der Sicherung stehen Challenges so wenig wie die Gruppen, zu denen sie gehören.

## 38. Pläne und Rezepte teilen (6.5)

**In `health-test` und `health-echt` am 31.12.2026 ausgeführt, nicht noch einmal ausführen.** Nach den Dateien aus den Abschnitten 34 und 37 und vor dem Veröffentlichen der App, sonst steht unter „Wir“ bei den Plänen und Rezepten „Gerade nicht erreichbar“. Alles andere läuft ohne sie weiter, und die jetzige App läuft vorher und nachher. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270125000000_teilen.sql` im SQL Editor ausführen. Die Datei löscht nichts und ändert keine gespeicherten Werte.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `0`, `false`, `4`, `true`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.shared_items'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'shared_items') as anzahl,
  (select bool_or(has_any_column_privilege(r, 'public.shared_items', 'select, insert, update') or has_table_privilege(r, 'public.shared_items', 'delete, truncate'))
    from unnest(array['anon', 'authenticated', 'service_role']) r) as offen,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and proconfig = array['search_path=""']
    and proname in ('my_shared_items', 'share_item', 'take_shared_item', 'withdraw_shared_item')
    and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) as funktionen,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.my_shared_items()%' as herunterladen;
```

In der Sicherung steht nicht, was gerade geteilt ist. Übernommene Kopien sind normale eigene Pläne und Rezepte und stehen darin.

## 39. Laufstrecken (4.4)

**In beiden Projekten ausgeführt und kontrolliert am 31.12.2026.** Muss vor dem Veröffentlichen der App laufen, sonst scheitert der Import von Läufen. Alles andere geht auch ohne, und die alte App läuft danach unverändert weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270126000000_laufstrecken.sql` im SQL Editor. Es kommt eine leere Tabelle dazu, kein Wert ändert sich. Ein zweites Ausführen bricht mit „already exists“ ab und ändert nichts.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `3`, `true`, `false`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.workout_routes'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'workout_routes') as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.workout_routes%' and pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.workout_routes%' as eigene_daten,
  has_table_privilege('anon', 'public.workout_routes', 'select') or has_column_privilege('authenticated', 'public.workout_routes', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.workout_routes', 'points', 'update') as zu_viel;
```

## 40. Verbindung mit Garmin (1.11)

**Am 31.12.2026 in `health-test` und, nach einer Sicherung, in `health-echt` ausgeführt und kontrolliert.** Muss laufen, bevor `GARMIN_SCHLUESSEL` in Vercel steht, sonst lässt sich Garmin nicht verbinden. Die jetzige App läuft danach unverändert weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270127000000_garmin.sql` im SQL Editor. Es kommt eine leere Tabelle dazu, kein Wert ändert sich. Warnt Supabase vor einer „destructive operation“, sind die Löschbefehle in den neuen Funktionen gemeint, beim Ausführen der Datei löscht keiner davon etwas. Ein zweites Ausführen bricht mit „already exists“ ab und ändert nichts.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `3`, `true`, `3`, `false`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.garmin_connections'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'garmin_connections') as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.garmin_connections%' and pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.garmin_connections%' as eigene_daten,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and not prosecdef and proname in ('connect_garmin', 'take_garmin_connections', 'save_garmin') and not has_function_privilege('anon', oid, 'execute')
    and has_function_privilege('authenticated', oid, 'execute') = (proname = 'connect_garmin') and has_function_privilege('service_role', oid, 'execute') = (proname <> 'connect_garmin')) as funktionen,
  has_column_privilege('authenticated', 'public.garmin_connections', 'encrypted_key', 'select') or has_column_privilege('authenticated', 'public.garmin_connections', 'person_id', 'insert') or has_any_column_privilege('authenticated', 'public.garmin_connections', 'update')
    or has_any_column_privilege('anon', 'public.garmin_connections', 'select, insert, update') or has_table_privilege('anon', 'public.garmin_connections', 'delete') as zu_viel;
```

**Wird eine ältere Datei, die „Herunterladen“ oder „Löschen“ neu anlegt, später noch einmal ausgeführt,** danach den letzten Block dieser Datei ab `do $do$` wiederholen.

Die Sicherung muss dafür nicht neu eingerichtet werden. Sie lässt die Verbindung absichtlich weg: Nach einem Verlust verbindet sich jeder neu mit Garmin.

## 41. Puls im Training (4.2)

**In beiden Projekten ausgeführt und kontrolliert am 31.12.2026.** Muss vor dem Veröffentlichen der App laufen. Fehlt die Tabelle, zeigt die App Trainings ohne Puls, nur der Import von Läufen mit Puls scheitert. Die alte App läuft danach unverändert weiter. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270128000000_puls.sql` im SQL Editor. Es kommt eine leere Tabelle dazu, kein Wert ändert sich. Ob diese Datei oder die aus Abschnitt 40 zuerst läuft, ist egal. Ein zweites Ausführen bricht mit „already exists“ ab und ändert nichts. Danach die wöchentliche Sicherung auf dem PC neu einrichten (`docs/sicherung.md`), sonst fehlt der Puls darin.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `3`, `true`, `false`, `true`:

```sql
select (select relrowsecurity from pg_class where oid = 'public.workout_pulse'::regclass) as regeln,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'workout_pulse') as anzahl,
  pg_get_functiondef('public.export_my_data()'::regprocedure) like '%public.workout_pulse%' and pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%public.workout_pulse%' as eigene_daten,
  has_table_privilege('anon', 'public.workout_pulse', 'select') or has_column_privilege('authenticated', 'public.workout_pulse', 'person_id', 'insert') or has_column_privilege('authenticated', 'public.workout_pulse', 'kcal', 'insert') or has_function_privilege('authenticated', 'public.save_workout_pulse(text, jsonb, jsonb)', 'execute') as zu_viel,
  has_function_privilege('service_role', 'public.save_workout_pulse(text, jsonb, jsonb)', 'execute') as server;
```

## 42. Weitere Werte von Garmin (2.8)

**In `health-test` und `health-echt` seit dem 01.01.2027 ausgeführt und kontrolliert, nicht noch einmal ausführen.** Die App läuft auch ohne: Dann fehlen nur Body Battery, Stress, Blutsauerstoff und VO₂max, und im Protokoll von Vercel steht bei jedem Abruf „Supabase antwortet auf rpc/save_garmin_values mit 404“. Braucht Abschnitt 40. Vorher sichern (`docs/sicherung.md`). Zuerst in `health-test`, danach in `health-echt`: den ganzen Inhalt von `supabase/migrations/20270129000000_garmin_extras.sql` im SQL Editor. Es kommt nur eine Funktion dazu, kein Wert ändert sich. Warnt Supabase vor einer „destructive operation“, ist der Löschbefehl in der neuen Funktion gemeint, beim Ausführen der Datei löscht er nichts. Ein zweites Ausführen bricht mit „already exists“ ab und ändert nichts. Die Werte kommen mit dem nächsten Abruf, frühestens 30 Minuten nach dem letzten.

Kontrolle, erwartet wird genau eine Zeile mit `true`, `false`:

```sql
select has_function_privilege('service_role', 'public.save_garmin_values(uuid, jsonb)', 'execute') as server,
  has_function_privilege('authenticated', 'public.save_garmin_values(uuid, jsonb)', 'execute') or has_function_privilege('anon', 'public.save_garmin_values(uuid, jsonb)', 'execute') as zu_viel;
```

Die Sicherung muss dafür nicht neu eingerichtet werden.
