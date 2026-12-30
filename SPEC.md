# Spezifikation: Health Tracker für zwei, V1

**Status:** Freigegeben von Leandro und Justin am 22.12.2026.
**Grundlage:** Justins Vorschlag vom 22.12.2026. Ergänzungen sind mit *(Ergänzung)* markiert.
**Geplante Änderung:** [Freunde und Gruppen statt „für zwei“](SPEC-freunde-gruppen.md), von Leandro freigegeben am 27.12.2026, Justins Freigabe steht aus.
**Umgesetzt am 30.12.2026:** [Neuer Aufbau der App](SPEC-neuer-aufbau.md), von Leandro freigegeben. Justins Freigabe und der Test auf dem iPhone stehen aus.

**Umfang, 30.12.2026:** Gebaut wird vorerst nur bis Stufe 6. Die Stufen 7 bis 9 sind zurückgestellt, von beiden entschieden. Vielleicht greifen wir sie in zwei bis drei Monaten wieder auf.

## Ziel

Unsere Uhren sammeln viele Zahlen. Die App erklärt, was sie bedeuten, und verbindet sie mit Training, Essen und Alltag.

**Nutzer:** genau zwei, Justin mit Apple Watch und Leandro mit Garmin. Kein App Store, keine Werbung, keine fremden Nutzer.

**Kosten:** 0 € extra. Nur kostenlose Dienste und Claude Pro, das beide schon haben.

## Datenwege

- **Justin:** Apple Watch → Apple Health → Kurzbefehl sendet → Datenbank → Web-App
- **Leandro:** Garmin → Garmin Connect → unser Server holt ab → Datenbank → Web-App

Die Daten kommen zeitversetzt, meist einmal am Morgen.

*(Ergänzung, 25.12.2026)* Jeder kann einem eigenen Programm, etwa einem Dashboard zu Hause, alle eigenen Daten zum Lesen geben. Eingetragen wird weiter nur in der App.

## Module

*(Ergänzung, 30.12.2026)* Unten stehen fünf Bereiche, ihre Tabs oben: **Heute** (Übersicht, Trends), **Einträge** (Tagebuch, Gewohnheiten, Atemübung), **Ernährung** (Kalorientracker, Rezepte), **Training** (Übersicht, Läufe, Übungen) und **Wir**.

| Modul | Inhalt | Stufe |
|---|---|---|
| Heute | Erholung mit Begründung, Tagesplan, Morgenbericht | 1, 3 |
| Schlaf | Phasen, Regelmäßigkeit, Schlafdefizit | 2 |
| Herz und Körper | Puls, HRV, Blutdruck, Weight Tracker mit Fotos | 2 |
| Archiv | Alle alten Health-Daten, Jahresrückblick | 2, 9 |
| Tagebuch | Stimmung, Stress, Koffein, eigene Felder. Der heutige Tag bleibt offen und speichert von selbst, Änderungen bleiben sichtbar | 3 |
| Gewohnheiten | Serien, Ziele, Meilensteine, Erfolge | 3, 9 |
| Training | Pläne, Sätze, Läufe, Summen für Woche, Monat und Jahr, Bestleistungen, Belastung | 4 |
| Ernährung | Barcode-Scan, Makros und Kalorien je Mahlzeit, Wasser, Rezepte mit Foto | 5 |
| Freunde und Gruppen | Vergleich in Gruppen, Challenges, geteilte Pläne | 6 |
| Coach | Claude beantwortet Fragen zu den eigenen Daten. Vorerst zurückgestellt (30.12.2026) | 7 |
| Zusammenhänge | Zwei Werte nebeneinander, eigene Experimente. Vorerst zurückgestellt, einen Bereich „Labor“ gibt es nicht mehr (30.12.2026) | 8 |
| Gesundheitsakte | Blutwerte, Medikamente, PDF für den Arzt. Vorerst zurückgestellt (30.12.2026) | 8 |

HRV (Herzfrequenzvariabilität) ist die Schwankung der Abstände zwischen Herzschlägen.

*(Ergänzung, 27.12.2026, Wunsch von Leandro, Justin prüft)* Training: Pläne baut man selbst oder lässt sie sich nach Ziel vorschlagen (Muskeln aufbauen, abnehmen, halten), mit Kalorien, Schritten und Läufen. Der Vorschlag folgt festen Regeln in der App, ohne Sprachmodell. Der Fortschritt je Übung steht über 90 oder 365 Tage, und die App empfiehlt, ob und um wie viel das Gewicht steigen sollte. Übernommen wird es nur per Tipp.

*(Ergänzung, 27.12.2026, Wunsch von Leandro, Justin prüft)* Eigene Übungen legt man mit Name, Gerät und Muskeln an, ohne Bild. Was auf „Heute“ steht und in welcher Reihenfolge, wählt jeder selbst, zum Beispiel das Training von heute oder was schon gegessen ist.

## Anforderungen, die überall gelten

1. Jeder sieht nur eigene Daten. Andere sehen etwas erst, wenn man einer Gruppe beitritt, und nur die dort festgelegten Messwerte. Austreten geht jederzeit.
2. Zwei Konten mit Passwort, neue Registrierungen gesperrt.
3. Doppeltes Senden ergibt dasselbe Ergebnis.
4. Fehlende Werte bleiben leer und werden nie als 0 gespeichert.
5. Unmögliche Werte werden abgelehnt und gemeldet.
6. Die Erholung nennt immer ihre Begründung und erscheint erst ab 14 Tagen Daten.
7. Die App stellt keine Diagnosen und ersetzt keinen Arzt. Hinweise auf ungewöhnliche Werte sind kein Notfallalarm.
8. Bedienbar auf iPhone und PC, hell und dunkel.
9. Jeder kann alle eigenen Daten herunterladen und löschen.
10. Fotos und Coach sind freiwillig.
11. Was Garmins Schnittstelle nicht liefert, ist für Garmin nicht verfügbar. Die App sagt das an der Stelle und zeigt weder 0 noch einen geschätzten Wert. Die Erholung rechnet mit den vorhandenen Werten und nennt den fehlenden.

## Datenschutz

- Das Repo ist öffentlich und enthält nur Code, Dokumente und erfundene Daten.
- Gespeichert wird bei Supabase in der EU.
- Als Verwalter könnten beide technisch alles lesen: Leandro über Supabase, Justin über den Server bei Vercel. Die Sicherung enthält ebenfalls Daten von beiden.
- Leandros Garmin-Schlüssel liegt verschlüsselt auf dem Server und lässt sich jederzeit bei Garmin löschen.
- Fotos verschlüsselt der Server, bevor sie zu Supabase gehen. Den Schlüssel dafür hat Justin.
- Wer den Coach nutzt, schickt seine Tageswerte an Anthropic.
- *(Ergänzung)* Wer die Erinnerung einschaltet, meldet sein Gerät beim Dienst des Browsers an (Apple, Google, Microsoft oder Mozilla). Gespeichert werden die Adresse des Geräts, Uhrzeit und Zeitzone. Der Dienst sieht, wann eine Erinnerung kommt, aber nie einen Inhalt.
- *(Ergänzung)* Wer einen Barcode sucht, der zu keinem eigenen Produkt gehört, schickt die Nummer über unseren Server an Open Food Facts. Dort kommt nicht an, wer gesucht hat. Kamerabilder verlassen das Gerät nie.
- *(Ergänzung, 26.12.2026)* Wer Essen nach Namen sucht: Grundlebensmittel sucht das Gerät selbst. Ab drei Buchstaben geht der Suchtext zusätzlich über unseren Server an Open Food Facts, damit auch Marken kommen. Wer sucht, kommt dort nicht an. Der Suchtext steht in keiner Adresse unserer App und in keinem Protokoll.
- *(Ergänzung)* Wer einen Lesezugang erstellt, gibt damit eigene Werte an ein Programm außerhalb der App. Es bekommt alle eigenen Daten, auch Tagebuch, Notizen und Gewohnheiten, aber keine Fotos und nichts vom anderen. Was es gespeichert hat, löscht die App nicht mit.
- Beim Ausstieg werden auch alte Sicherungen gelöscht.
- *(Ergänzung)* Gesundheitsdaten sind nach Art. 9 DSGVO besonders geschützt. Für rein private Nutzung nimmt Art. 2 Abs. 2 lit. c DSGVO persönliche und familiäre Tätigkeiten aus. Ob das hier vollständig greift, ist nicht rechtlich geprüft. Sobald jemand Drittes die App nutzt, muss das neu bewertet werden.

## Technik

Festgelegt durch den Vorschlag: Web-App auf dem Home-Bildschirm, Vercel (Server und Auslieferung), Supabase (Datenbank, Anmeldung, Dateien), iPhone-Kurzbefehl, Garmin Connect Personal API, Open Food Facts, Scriptable für Widgets. Dazu seit dem 26.12.2026 der Bundeslebensmittelschlüssel für Grundlebensmittel.

*(Ergänzung, bestätigt am 22.12.2026)* Next.js mit TypeScript, Vitest für Logik, Playwright für Abläufe im Browser. Begründung in `tasks/plan.md`.

**Befehle:** Node.js 26 wird gebraucht.

| Befehl | Zweck |
|---|---|
| `npm ci` | Pakete installieren |
| `npx playwright install chromium webkit` | Testbrowser installieren, einmalig und nach jedem Playwright-Update |
| `npm run dev` | App lokal starten |
| `npm run check` | **Alle Prüfungen:** Code-Regeln, Typen, Einzeltests, Build, Browsertests |

GitHub führt `npm run check` bei jedem Pull Request aus.

**Aufbau:** ein Ordner pro Modul, Zuständigkeit siehe `CLAUDE.md`.

**Schreibweise:** Code, Tabellen und Messwerte auf Englisch, Texte der App und Dokumente auf Deutsch. Tabellen und Messwerte in `snake_case`, JSON-Felder in `camelCase`.

## Teststrategie

- Rechenregeln (Tageswerte, Zeitumstellung, Erholung): automatische Einzeltests.
- Zugriffsrechte: automatische Tests, die es absichtlich mit dem falschen Konto versuchen.
- Schnittstelle: Tests gegen `contracts/openapi.json` und die Beispieldaten.
- Wichtigste Abläufe: Playwright, dazu ein Test auf dem echten iPhone.
- Echte Werte: Handvergleich mit Apple Health und Garmin Connect. Ergebnisse mit echten Zahlen bleiben außerhalb des Repos.

## Grenzen

- **Immer:** Tests vor dem Zusammenführen, Eingaben an der Schnittstelle prüfen, Sicherung vor Tabellenänderungen.
- **Vorher absprechen:** Datenformat, Tabellen, neue Bibliotheken und Dienste, Anmeldung und Rechte.
- **Nie:** echte Daten oder Schlüssel im Repo, Bezahltarife, Diagnosen, Freigaben ohne bestandenen Angriffstest, abgeschwächte Tests.

## Fertig, wenn

Jede Stufe hat ihre eigene Prüfung in `tasks/todo.md`. V1 ist fertig, wenn alle zehn bestanden sind.

## Später oder bewusst nicht

- Eigene Uhren-App und Live-Puls: bewusst nicht.
- Aus Justins Konzept, noch ohne Aufgabe: Module ausblenden (für „Heute“ seit 1.14 möglich), Vorschlag für die Schlafenszeit, Vergleich von Werktagen und Wochenende, Herzfrequenzzonen, EKGs aus dem Komplettexport, Nahrungsergänzung, Vergleich beliebiger Zeiträume.
- Eigene iPhone-App: höchstens als Experiment, Entscheidung in Aufgabe 9.5. Grund: 99 $ pro Jahr oder Ablauf nach sieben Tagen.

## Offen

Siehe [docs/offene-fragen.md](docs/offene-fragen.md).
