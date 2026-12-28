# Anmeldung einrichten (Aufgabe 1.3)

Für Leandro. Voraussetzung: Schritt 6 aus [supabase-einrichten.md](supabase-einrichten.md) ist erledigt, Schritt 7 folgt nach dem Anlegen der Konten. Alles zuerst in `health-test`, danach in `health-echt`. Passwörter und Schlüssel gehören in den Passwortmanager, nie in dieses Repo oder in einen Chat.

## 1. Registrierung sperren

Im Dashboard unter Authentication > Sign In / Providers:

- „Allow new users to sign up“: **aus**
- „Allow anonymous sign-ins“: **aus**
- Beim Anbieter „Email“ die Mindestlänge des Passworts festlegen, empfohlen sind **16** Zeichen

## 2. Konten anlegen

Authentication > Users > „Add user“ > „Create new user“, mit „Auto Confirm User“. Jeder tippt sein Passwort selbst ein, am besten zusammen an einem Rechner. Empfohlen ist ein langes, zufälliges Passwort aus dem Passwortmanager. Es darf sonst nirgends benutzt werden. Es ist der einzige Schutz des Kontos.

In `health-test` nur erfundene E-Mail-Adressen verwenden, etwa `a@example.com`.

## 3. Server verbinden

`SUPABASE_PUBLISHABLE_KEY` ist der „Publishable key“ unter Settings > API Keys. Er öffnet keine Daten, gehört aber nicht ins Repo: Mit ihm lassen sich Passwörter direkt bei Supabase ausprobieren, an der App vorbei.

- **Lokal:** in `.env.local` ergänzen, vom Testprojekt.
- **Vercel (Justin):** Die Verbindung zwischen Supabase und Vercel legt die Variable laut Anleitung selbst an. Nachsehen, ob sie für „Production“ und „Preview“ da ist und zum selben Projekt gehört wie `SUPABASE_URL`.

## 4. Prüfen

Die Sperre am echten Projekt, auch an der App vorbei:

`node --env-file=.env.local konto/registrierung-pruefen.mjs`

In `.env.local` steht immer `health-test`. **Für `health-echt` deshalb noch einmal**, in PowerShell mit dessen Adresse und Publishable Key. Die erste Zeile der Ausgabe nennt das geprüfte Projekt:

```powershell
$env:SUPABASE_URL = Read-Host "Adresse von health-echt"; $env:SUPABASE_PUBLISHABLE_KEY = Read-Host "Publishable Key"; node konto/registrierung-pruefen.mjs; Remove-Item Env:SUPABASE_URL, Env:SUPABASE_PUBLISHABLE_KEY
```

Beide Male muss „In Ordnung“ erscheinen. Danach `npm run dev` starten und `http://localhost:3000/anmelden` öffnen: anmelden, abmelden, wieder anmelden. Danach dasselbe online und auf dem iPhone.

## 5. Registrierung mit Einladungscode (6.14)

**Erst mit der Freischaltung (6.17) für fremde Personen öffnen.** Bis dahin bleibt sie in „Production“ aus. Startliste, Ablauf und Rückweg stehen in [freischaltung.md](freischaltung.md).

- Die Sperre aus Schritt 1 bleibt **an**. Neue Konten legt nur unser Server an, mit `SUPABASE_SECRET_KEY` und nur mit gültigem Code. Schritt 4 muss deshalb auch danach „In Ordnung“ melden.
- **Vercel (Justin):** `REGISTRIERUNG` mit dem Wert `offen` anlegen, zum Ausprobieren nur für „Preview“. Danach neu veröffentlichen. Jeder andere Wert oder keiner heißt: keine Codes, keine neuen Konten. **Vorher müssen die Dateien aus `docs/supabase-einrichten.md`, Abschnitte 28 bis 31, in der Datenbank dahinter gelaufen sein**, sonst lässt sich die Einwilligung nicht speichern, und niemand kommt an seine Werte.
- **Wieder schließen:** `REGISTRIERUNG` auf `zu` stellen, nicht löschen. Ohne Wert fragt die App auch nicht mehr nach der Einwilligung.
- Codes erstellen nur Leandro und Justin unter „Konto“ > „Jemanden einladen“. Wer das darf, steht nur in der Datenbank (`docs/supabase-einrichten.md`, Abschnitt 31), alle anderen sehen den Punkt nicht. Jeder Code gilt für ein Konto und sieben Tage. Bei 20 Konten ist Schluss.
- **Einwilligung:** Die App fragt danach, sobald `REGISTRIERUNG` gesetzt ist, auch die beiden vorhandenen Konten. Der Text steht in `app/einwilligung/page.tsx` und ist ein Entwurf. Ändert er sich inhaltlich, bekommt `konto/einwilligung.ts` eine neue Fassung, dann fragt die App alle noch einmal.
- Vergessenes Passwort: wie unter „Handy verloren“, Schritt 1.
- **Konto löschen:** macht jeder selbst unter „Konto“ > „Konto löschen“, bestätigt mit dem Passwort. Geht das nicht, hilft `docs/supabase-einrichten.md`, Abschnitt 30. Danach ist die E-Mail-Adresse wieder frei.

## Handy verloren

Auf dem Handy ist das Konto angemeldet, und oft liegt dort auch das Passwort. Deshalb in dieser Reihenfolge, am besten beide zusammen. Leandro sichert zuerst (`docs/sicherung.md`, Schritt 3 unter „Einrichten“), denn wer das Handy hat, kann auch alles löschen.

1. **Neues Passwort setzen.** In PowerShell, mit den Angaben von `health-echt` und der Kennung des Kontos (Authentication > Users):

   ```powershell
   $url = Read-Host "Adresse"; $key = Read-Host "Secret Key"; $id = Read-Host "Kennung des Kontos"; $neu = Read-Host "Neues Passwort"
   Invoke-RestMethod -Method Put -Uri "$url/auth/v1/admin/users/$id" -Headers @{ apikey = $key } -ContentType "application/json" -Body ([Text.Encoding]::UTF8.GetBytes((@{ password = $neu } | ConvertTo-Json))) | Select-Object id, updated_at
   ```

   **Nur weiter, wenn `id` und `updated_at` erscheinen.** Bei einer Fehlermeldung gilt noch das alte Passwort. Danach aufräumen:

   ```powershell
   Clear-Host; Remove-Variable key, neu
   ```
2. **Geräte abmelden und Kurzbefehl sperren.** Im SQL Editor, alles zusammen:

   ```sql
   begin;
   delete from auth.sessions where user_id = '<Kennung des Kontos>';
   update public.ingest_keys set revoked_at = now() where person_id = '<Kennung des Kontos>' and revoked_at is null;
   commit;
   ```
3. **Passwort des E-Mail-Kontos ändern.** Wer das Postfach öffnen kann, kommt darüber womöglich auch in dieses Konto.
4. Auf dem neuen Handy anmelden und unter „Konto“ einen neuen Schlüssel für den Kurzbefehl erstellen.
5. **Eine Stunde nach Schritt 2 noch einmal unter „Konto“ nachsehen** und jeden Schlüssel sperren, den du nicht selbst erstellt hast.

Der Grund für Schritt 5: Ein Gerät, das gerade angemeldet war, kann noch bis zu einer Stunde alles herunterladen oder löschen und Schlüssel erstellen oder sperren. So lange gilt sein Zugriffstoken. Ein so erstellter Schlüssel gälte unbegrenzt. Das Handy zusätzlich über „Wo ist?“ sperren.

## Gut zu wissen

- Ohne Nutzung bleibt ein Gerät 30 Tage angemeldet. „Abmelden“ gilt nur für das Gerät, auf dem man klickt.
- Supabase begrenzt Versuche: 150 Anmeldungen in 5 Minuten. Weil alle Anfragen vom Server kommen, zählt es für beide zusammen. Das reicht für über 40.000 Versuche am Tag, den Schutz vor Raten leisten deshalb vor allem lange Passwörter. Probiert ein Fremder massenhaft Anmeldungen, könnte das auch euch abmelden.
- **Bremse gegen Raten:** In der Firewall von Vercel gilt seit dem 25.12.2026 eine Begrenzung für jede Anfrage mit `POST`, außer an `/api/ingest`: 30 in 10 Minuten je IP-Adresse, danach Antwort 429. Nur `/anmelden` zu begrenzen reicht nicht, die Anmeldung lässt sich über jede Seite abschicken. Auch Speichern im Tagebuch zählt mit, und im selben WLAN zählen beide zusammen. **Vor der Freischaltung (6.17) stellt Justin sie auf 100:** Mehrere Personen im selben WLAN haben nach außen dieselbe Adresse, und mit 30 sperrten sie sich gegenseitig aus. Gegen Raten reicht auch das, denn ein Passwort hat mindestens 16 Zeichen. Der Gratis-Tarif erlaubt genau eine solche Regel. Eine neue Adresse, die viele Anfragen mit `POST` bekommt, muss dort zusätzlich ausgenommen werden.
- Neue Seiten mit persönlichen Daten rufen als Erstes `requirePerson()` aus `konto/sitzung.ts` auf.
