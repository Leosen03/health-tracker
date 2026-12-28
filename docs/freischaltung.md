# Freischaltung (Aufgabe 6.17)

Der Weg bis zum ersten fremden Konto. Fremd heißt: jedes Konto außer denen von Leandro und Justin.

**Stand 28.12.2026: noch nicht freigeben.** Es fehlt vor allem die Antwort auf Frage 1 in [rechtsfragen.md](rechtsfragen.md).

## 1. Startliste

Geöffnet wird erst, wenn alles abgehakt ist. Was die automatischen Tests schon belegen, steht hier nicht noch einmal.

**Beide**

- [ ] Die [Rechtsfragen](rechtsfragen.md) sind von jemandem vom Fach beantwortet, Folgen für Text und Technik umgesetzt.
- [ ] Justin stimmt den Freunden und Gruppen zu, dazu „nur Leandro und Justin laden ein“ und „kein Impressum“.
- [ ] Zwei echte Konten befreunden sich, gründen eine Gruppe und sehen ihre Werte nebeneinander, auf iPhone und PC.
- [ ] Der letzte Lauf von „Prüfung“ auf `main` ist grün.

**Leandro**

- [ ] Sicherung neu eingerichtet und einmal von Hand gestartet, danach probeweise zurückgespielt ([sicherung.md](sicherung.md)). Die alte Fassung sichert keine Einwilligungen und löscht keine alten Dateien.
- [ ] Der Ordner der Sicherungen liegt nicht in OneDrive, und es gibt keine weiteren Kopien.
- [ ] Tests auf dem iPhone: Benutzername, Bild aus der Kamera, Freunde, Gruppe, Vergleich, Registrieren, Einwilligen, Konto löschen.
- [ ] Probe in der Vorschau bestanden (Abschnitt 2).
- [ ] `konto/registrierung-pruefen.mjs` meldet für `health-echt` „In Ordnung“ ([anmeldung-einrichten.md](anmeldung-einrichten.md), Schritt 4).
- [ ] Speicher nachgesehen, unter 400 MB ([supabase-einrichten.md](supabase-einrichten.md), Abschnitt 31).

**Justin**

- [ ] Eigener Angriffstest 6.2 ohne Fund.
- [ ] Vercel: Team Settings > Data Preferences, KI-Training **aus**. Sonst darf Vercel im Gratis-Tarif Inhalte dafür nutzen und weitergeben. Das lohnt sich sofort, nicht erst zur Freischaltung.
- [ ] Vercel: Settings > Deployment Protection angesehen. Alte Veröffentlichungen behalten ihre alten Einstellungen und dürfen nicht für jeden offen sein.
- [ ] Bremse in der Firewall auf 100 gestellt ([anmeldung-einrichten.md](anmeldung-einrichten.md), „Gut zu wissen“).
- [ ] Änderungen in `ui`, `gewicht` und `public/gewicht/tracker.js` angesehen.
- [ ] `FOTO_SCHLUESSEL` von Production liegt im Passwortmanager. Ohne ihn sind alle Fotos verloren, auch die in der Sicherung.

**Überwachung**

- [ ] Auf GitHub unter Actions > „Läuft die App?“ > „Run workflow“ einmal von Hand gestartet, Ergebnis grün.
- [ ] Die Mail bei einer Störung kommt an: auf einem Testbranch die Adresse in `status.yml` absichtlich falsch schreiben, dort „Run workflow“ starten, Mail abwarten, Branch löschen. **Das muss Leandro machen:** Von Hand gestartet geht die Mail an die Person, die startet, nach Zeitplan an die, die ihn angelegt hat.

## 2. Probe in der Vorschau

Mit `health-test` und erfundenen Angaben. Vorher den Stand von `main` in den Branch `vorschau` bringen.

1. **Justin:** in Vercel `REGISTRIERUNG` = `offen` anlegen, nur für „Preview“, danach `vorschau` neu veröffentlichen.
2. **Leandro:** in `health-test` einem Testkonto das Einladen erlauben ([supabase-einrichten.md](supabase-einrichten.md), Abschnitt 31, Schritt 3).
3. Mit diesem Testkonto anmelden. Die App fragt nach der Einwilligung, danach geht alles wie vorher.
4. **Das Recht zum Einladen muss die Einwilligung überstehen.** Erwartet wird in der Zeile des Testkontos `true` und ein Datum:

   ```sql
   select id, raw_app_meta_data -> 'einladen' as darf_einladen, raw_app_meta_data ->> 'consent' as fassung from auth.users order by created_at;
   ```
5. Code erstellen, in einem privaten Fenster damit registrieren, zustimmen, Werte eintragen, einer Gruppe beitreten.
6. Denselben Code noch einmal versuchen: abgelehnt. Mit dem neuen Konto „Konto“ öffnen: kein „Jemanden einladen“.
7. **Kennung und E-Mail des neuen Kontos notieren** (Authentication > Users), danach ist die Kennung nicht mehr zu finden, und mit einer falschen zeigt die Abfrage immer `keine`. Dann das Konto in der App löschen und mit der Abfrage aus Abschnitt 30, Schritt 4 prüfen: `keine`.
8. Dem Testkonto das Einladen wieder nehmen und in `health-test` offene Codes löschen (Abschnitt 4). **Justin** löscht `REGISTRIERUNG` für „Preview“ und veröffentlicht `vorschau` neu, vorher wirkt es nicht.

## 3. Öffnen

An einem Tag, an dem beide Zeit haben. Leandro sichert vorher.

1. **Justin:** `REGISTRIERUNG` = `offen` für „Production“, danach neu veröffentlichen. Vorher wirkt es nicht.
2. **Beide** melden sich an, lesen den Text und stimmen zu. Bis dahin öffnet die App der Person keine Werte. Der Kurzbefehl sendet weiter, ein Lesezugang liefert weiter, und in einer gemeinsamen Gruppe bleiben ihre Werte sichtbar.
3. Leandro prüft mit der Abfrage aus der Probe, Schritt 4, dass beide noch einladen dürfen.
4. Zwei Tage nur zu zweit weiter nutzen, die Überwachung bleibt grün.
5. Dann **ein** Code für **eine** Person. Sie bekommt vorher den Link zu `/datenschutz` und erfährt, an wen sie sich bei Problemen wendet.
6. Nach einer Woche ohne Fund entscheiden beide über weitere Codes.

## 4. Zurück

| Was ist los? | Was tun? | Wer? |
|---|---|---|
| Keine neuen Konten mehr | **Beides:** In `health-echt` offene Codes löschen, das wirkt sofort: `delete from public.invite_codes where used_at is null;` Dann `REGISTRIERUNG` auf `zu` stellen und neu veröffentlichen. `zu` allein lässt die Codes in der Datenbank bis zu sieben Tage gültig | Leandro, Justin |
| Eine Person soll gehen | Sie löscht ihr Konto selbst, sonst [supabase-einrichten.md](supabase-einrichten.md), Abschnitt 30 | Leandro |
| **Jemand sieht fremde Werte** | Sofort alles anhalten: in Supabase bei `health-echt` das Projekt pausieren (Settings > General). Dann kommt niemand mehr an Daten, auch nicht an der App vorbei. Danach Abschnitt 6 | Leandro |

- **`zu` eintragen, nicht löschen.** Ohne Wert fragt die App nicht mehr nach der Einwilligung.
- **In Vercel nie auf eine Version zurückrollen, die älter ist als die letzte Änderung an `REGISTRIERUNG`.** Sie behält die Einstellung von damals: Eine von vor dem Öffnen fragt nicht nach der Einwilligung, eine von vor dem Schließen lässt wieder Konten zu. Stattdessen den Fehler mit einem Pull Request zurücknehmen.
- Nach einer Pause holt der Kurzbefehl höchstens sieben Tage nach.

## 5. Die Überwachung meldet sich

GitHub fragt stündlich `/api/status` und schickt eine Mail, wenn vier Versuche scheitern. Sie geht nur an eine Person: die den Zeitplan in `.github/workflows/status.yml` angelegt, zuletzt geändert oder wieder eingeschaltet hat. Die Antwort steht im Protokoll des Laufs:

| Antwort | Bedeutung | Zuerst nachsehen |
|---|---|---|
| `"failing":["database","auth"]` | Supabase antwortet gar nicht, oder die Angaben auf dem Server fehlen | [status.supabase.com](https://status.supabase.com), dann das Dashboard: Ist `health-echt` pausiert? |
| `"failing":["database"]` | Nur die Datenbank fehlt | Supabase > `health-echt` > Logs, dort nur einen Tag lang, dazu der Secret Key in Vercel: Wurde er erneuert? |
| `"failing":["auth"]` | Nur die Anmeldung fehlt | wie oben, dazu der Publishable Key in Vercel |
| etwas anderes oder keine Antwort | Vercel oder die App selbst | [vercel-status.com](https://www.vercel-status.com), dann Justin: letzte Veröffentlichung, Protokoll. **Es reicht im Gratis-Tarif nur eine Stunde zurück** |

**Was sie nicht merkt:** Fehler auf einzelnen Seiten, eine Anmeldung, die zwar antwortet, aber niemanden hereinlässt, langsame Antworten, einen stehengebliebenen Kurzbefehl, eine ausgefallene Sicherung (die meldet sich auf Leandros PC) und einen vollen Speicher. GitHub kann den Zeitplan verspätet starten und schaltet ihn ab, wenn sich im Repo 60 Tage nichts tut.

**Jeden Monat, Leandro:** Speicher nachsehen, letzte Sicherung ansehen, prüfen, ob „Läuft die App?“ noch läuft.

## 6. Wenn Daten in falsche Hände geraten sind

1. Anhalten wie in Abschnitt 4. Nichts löschen, was zeigt, wie es dazu kam.
2. Protokolle von Vercel und Supabase sofort sichern, außerhalb des Repos. Sie verschwinden nach einer Stunde und nach einem Tag.
3. Aufschreiben: seit wann, wessen Werte, welche, wer sie gesehen haben kann. **Nicht in ein Issue, das Repo ist öffentlich.**
4. Den Betroffenen Bescheid geben.
5. **Gilt die DSGVO, läuft ab dem Bemerken eine Frist von 72 Stunden** für die Meldung an die Datenschutzbehörde (Art. 33). Ob sie gilt, ist Frage 2 in [rechtsfragen.md](rechtsfragen.md). Im Zweifel dort anrufen.
6. Erst wieder öffnen, wenn ein Test den Fehler zeigt und die Behebung ihn bestehen lässt.
