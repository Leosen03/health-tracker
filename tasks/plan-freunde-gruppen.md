# Umsetzungsplan: Freunde und Gruppen

**Status:** Von Leandro freigegeben am 27.12.2026. Justins Freigabe steht aus.
**Quelle:** [SPEC-freunde-gruppen.md](../SPEC-freunde-gruppen.md). **Aufgaben:** [todo.md](todo.md), Stufe 6, Aufgaben 6.6 bis 6.17. Was hier nicht steht, gilt weiter wie in [plan.md](plan.md).

## Ablauf in drei Blöcken

```
Block A  6.6 Tests stabil → 6.7 Benutzername ─┬─ 6.8 Profilbild
                                              └─ 6.9 Freunde
Block B  6.9 → 6.10 Gruppen (Datenbank) ─┬─ 6.11 Gruppen (App)
                                         └─ 6.12 Vergleich
         6.8 + 6.11 + 6.12 → 6.13 „Wir“ und Umstieg → 6.2 Angriffstest → online für zwei
Block C  6.7 → 6.14 Registrierung, 6.15 Konto löschen, 6.16 Datenschutz und Grenzen
         6.2 + 6.14 + 6.15 + 6.16 → 6.17 Freischaltung
```

Nach jedem Block prüft `pruefer`, danach empfiehlt sich eine neue Sitzung. Online geht Block B erst mit Justins Zustimmung, das erste fremde Konto erst nach 6.17.

## Architektur

### Tabellen

| Tabelle | Inhalt | Sicherung durch die Tabelle selbst |
|---|---|---|
| `profiles` | Benutzername, verschlüsseltes Bild, öffentliche Kennung | Name einmalig, Form geprüft |
| `friendships` | Ein Paar, wer angefragt hat, wann angenommen | Jedes Paar nur einmal, auch bei gleichzeitigen Anfragen |
| `groups` | Name, Messwerte, wer sie leitet | Mindestens ein bekannter Messwert |
| `group_members` | Person, Platz 1 bis 4, eingeladen, beigetreten | **Jeder Platz nur einmal: Eine fünfte Person passt nie hinein** |
| `invite_codes` | Prüfsumme des Codes, Ablauf, benutzt | Nur einmal einlösbar, anlegen dürfen nur Leandro und Justin (6.16) |
| `consents` | Fassung und Zeitpunkt der Einwilligung | – |

Offene Einladungen belegen schon einen Platz. So können auch zwei gleichzeitige Zusagen die Grenze nicht überschreiten.

### Alles läuft über Funktionen der Datenbank

Die neuen Tabellen sind für angemeldete Personen ganz verschlossen. Lesen und Ändern geht nur über wenige Funktionen, jede bestimmt die Person selbst aus der Anmeldung.

| Funktion | Aufgabe |
|---|---|
| `my_circle()` | Eigenes Profil, Freunde, Anfragen, Einladungen und Gruppen in einer Antwort |
| `set_username`, `set_picture`, `picture_of` | Profil |
| `search_people` | Bis zu fünf Namen ab drei Zeichen |
| `request_friend`, `answer_friend`, `remove_friend` | Freunde |
| `create_group`, `invite_to_group`, `answer_invite`, `leave_group`, `remove_member`, `rename_group` | Gruppen |
| `compare_group` | Fertige Ergebnisse einer Gruppe |

**Warum:** Beim Gewicht stehen Zahl, Notiz und Maße in einer Zeile, und Zugriffsregeln öffnen immer die ganze Zeile. Eine Funktion gibt nur die Zahl und das Datum heraus.

**Dafür ändern wir eine bestehende Prüfung.** Ein Test verbietet heute jede Funktion, die mit den Rechten ihres Besitzers läuft. Genau das brauchen diese Funktionen, um fremde Zeilen auszuwerten. Statt des Verbots gilt künftig eine feste Liste: Nur die hier genannten Funktionen dürfen es. Der Test verlangt für jede einen festen Suchpfad, keinen Zugriff ohne Anmeldung und einen eigenen Angriffstest. Alle übrigen Funktionen bleiben verboten.

**Andere Wege, verworfen:**
- Zugriffsregeln wie bisher bei `shares`: Sie gäben beim Gewicht auch Notizen und Tageswerte frei.
- Verwaltungsschlüssel des Servers: Dann schützte nur noch unser Servercode vor dem falschen Konto.

### `compare_group` gibt wenig preis

- **Fester Zeitraum:** Die Datenbank bestimmt Heute und die 30 Tage selbst. Dürfte der Aufrufer den Zeitraum wählen, könnte er aus Schnitten einzelne Tage zurückrechnen.
- **Gerundet:** Das erschwert dasselbe über mehrere Tage hinweg. Ganz ausschließen lässt es sich nicht, solange der Schnitt täglich weiterrückt.
- **Nur Beigetretene:** Wer eingeladen ist, sieht nichts und zeigt nichts.
- **Quelle:** Von Hand vor der Uhr, wie in `contracts/README.md`. Ein Test vergleicht das Ergebnis mit `choose()` in `heute/werte.ts`.

### Aufbau im Code

| Ordner | Inhalt |
|---|---|
| `freunde` (neu, Leandro) | Profil, Freunde, Gruppen, Einladungen |
| `freigaben` (Leandro) | Vergleich in der Gruppe, ersetzt den heutigen Inhalt |
| `konto` (Leandro) | Registrierung, Einwilligung, Konto löschen |
| `ui` (Justin prüft) | `bereiche.ts`, `rahmen.tsx`, `zwei-kreise.tsx` |

`freunde/daten.ts` bietet nur `getCircle()`. Jede Seite und der Punkt am Symbol lesen daraus, Datenbankdetails bleiben dahinter. Der neue Ordner kommt in die Tabelle in `CLAUDE.md`, das bestätigt Justin mit dem Pull Request.

**Seiten:** `/wir`, `/wir/freunde`, `/wir/einladung/[id]`, `/wir/gruppe/neu`, `/wir/gruppe/[id]`, `/konto/profil`, `/registrieren`, `/datenschutz`. Es entfallen `/konto/freigaben` und `/wir/vergleich`.

### Profilbild

Der Browser schneidet quadratisch zu und verkleinert auf 256 Pixel. Der Server nimmt nur JPEG bis 100 KB an, verschlüsselt mit `gewicht/schloss.ts` und liefert es ohne Zwischenspeichern aus. Bei jedem Abruf prüft die Datenbank, ob man das Bild sehen darf.

### Registrierung und Löschen

- Der Server löst den Code ein, legt dann das Konto an und speichert die Einwilligung. Scheitert das Anlegen, wird der Code wieder frei.
- Die Grenze von 20 Konten prüft die Datenbank beim Einlösen.
- Die E-Mail-Adresse wird nicht bestätigt, weil wir keine Mails verschicken. Das steht bei der Registrierung dabei.
- Die Fassung der Einwilligung steht zusätzlich in der Anmeldung. So braucht keine Seite eine weitere Abfrage.
- Nach dem Löschen gilt ein altes Zugriffstoken noch bis zu einer Stunde. Deshalb erkennt `current_person()` künftig nur Konten an, die es noch gibt.
- *(Ergänzung, 6.15)* Jede Zeile hängt zusätzlich per Fremdschlüssel am Konto. Sonst käme der Datei-Import, der mit dem Schlüssel des Servers schreibt, daran vorbei.

### Umstieg ohne Ausfall

Datenbankdateien ergänzen zuerst nur Neues, die laufende App stört das nicht. Danach geht die neue App online. Erst dann entfernt eine letzte Datei `shares` und `shared_values`. Leandro führt jede Datei selbst aus, zuerst in `health-test`, nach einer Sicherung in `health-echt`.

## Gestaltung

Die bestätigte Richtung gilt weiter: Karten, eine Aussage pro Karte, Werte auch als Wort.

- **Erkennungszeichen:** Aus den zwei Kreisen unter „Wir“ werden zwei bis vier sich überschneidende Kreise, einer je Mitglied, mit Bild oder Anfangsbuchstaben. In der Mitte steht, was die Gruppe teilt.
- **Vergleich:** Eine Karte je Messwert, eine Zeile je Person. „Du“ ist hervorgehoben, aber nicht nur durch Farbe.
- **Vor dem Beitritt:** Die geteilten Messwerte stehen als Liste über dem Knopf, nicht im Kleingedruckten. Der Knopf heißt „Beitreten und teilen“.
- **Bedienung:** Flächen mindestens 44 × 44 Punkte, alles mit Tastatur und Screenreader, doppelte Schriftgröße, hell und dunkel, weniger Bewegung auf Wunsch.

## Bedrohungsanalyse

| Stelle | Was schiefgehen kann | Gegenmaßnahme | Aufgabe |
|---|---|---|---|
| Vergleich | Fremder, bloßer Freund, Eingeladener oder Ausgetretener liest Werte | Mitgliedschaft bei jedem Aufruf geprüft, Angriffstest für jede Rolle | 6.12, 6.2 |
| Vergleich | Notizen, Maße oder nicht vereinbarte Messwerte kommen mit | Funktion nennt jedes Feld einzeln, Test sucht nach versteckten Markierungen | 6.12 |
| Vergleich | Aus Schnitten werden Tageswerte berechnet | Fester Zeitraum, gerundet | 6.12 |
| Gruppe | Fünfte Person durch gleichzeitige Zusagen | Vier feste Plätze in der Tabelle | 6.10 |
| Gruppe | Messwerte werden nachträglich erweitert | Keine Funktion und kein Recht zum Ändern | 6.10 |
| Gruppe | Jemand handelt für andere: einladen, entfernen, annehmen | Rolle in der Datenbank geprüft | 6.10 |
| Freunde | Suche verrät E-Mail oder Bild | Antwort enthält nur Name und öffentliche Kennung | 6.9 |
| Freunde | Massenhaft Anfragen | Höchstens 20 offene je Person | 6.9 |
| Profilbild | Gefährliche oder riesige Datei | Größe und Dateianfang geprüft, fester Dateityp in der Antwort | 6.8 |
| Zurück-Knopf | Gemerkte Seite zeigt Werte nach dem Austritt | `RefreshWhenRemembered` wie bisher | 6.12 |
| Registrierung | Codes erraten oder doppelt einlösen | Lange Zufallscodes, nur als Prüfsumme gespeichert, in einem Schritt eingelöst, Bremse | 6.14 |
| Registrierung | Jemand nutzt eine fremde E-Mail-Adresse | Bekannte Grenze, nur mit Einladung möglich | 6.14 |
| Löschen | Altes Token oder laufender Import schreibt nach dem Löschen | `current_person()` prüft das Konto, Fremdschlüssel auf das Konto | 6.15 |
| Verwaltung | Leandro und Justin können technisch alles lesen | Offen auf der Datenschutzseite und in der Einwilligung | 6.16 |

## Teststrategie

- **Datenbank:** Vitest mit echtem Postgres. Jede Funktion mit eigenem, fremdem, ausgetretenem und fehlendem Konto.
- **Gleichzeitiges Annehmen:** Die Testdatenbank hat nur eine Verbindung. Geprüft wird deshalb die Regel „ein Platz, eine Person“, dazu ein echter Doppelversuch in `health-test`.
- **Browser:** Playwright mit bis zu vier Konten, iPhone und PC. Dazu ohne Internet, ohne Daten, doppeltes Senden, Zeitumstellung.
- **Entfällt ein Verhalten,** ersetzt der neue Test den alten in derselben Aufgabe. Die Schutzfälle aus `freigaben.test.ts` und `vergleich.spec.ts` ziehen auf Gruppen um.
- **Von Hand:** iPhone, danach Justins eigener Angriff (6.2).

## Wer was macht

- **`spezialist`:** Datenbankteil von 6.10, 6.12, 6.14 und 6.15.
- **`umsetzer`:** Oberfläche und klar beschriebene Teile.
- **Hauptgespräch:** alles Übrige, Zusammenbau und Kontrolle.
- **`pruefer`:** Rechte und persönliche Daten sofort nach der Aufgabe, dazu jeder Block.

## Risiken

| Risiko | Was wir tun |
|---|---|
| Ein Fehler in einer Funktion mit Besitzerrechten öffnet fremde Daten | Feste Liste, Angriffstests, unabhängige Prüfung, anfangs nur zwei Konten |
| Justin lehnt etwas ab | Block A und B bleiben auf dem Branch. Er bekommt die Spezifikation jetzt |
| Justin ändert gleichzeitig `ui` | Änderungen dort erst in 6.13, vorher absprechen |
| Fotos füllen den Gratis-Speicher | Gemessen in 6.16: höchstens 20 MB Fotos je Konto, Gesamtgröße monatlich nachsehen (`docs/supabase-einrichten.md`, Abschnitt 31) |
| Rechtliches bleibt ungeklärt | 6.17 wartet. Für euch zwei ist der Umbau trotzdem nutzbar |
| Tests brechen auf langsamen Rechnern ab | 6.6 behebt das zuerst |

## Offen

Die Punkte aus [SPEC-freunde-gruppen.md](../SPEC-freunde-gruppen.md#offen) gelten weiter. Keiner davon hält Block A oder B auf.
