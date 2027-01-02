# Aufgaben

76 Aufgaben: 27 Justin, 43 Leandro, 6 gemeinsam. „Braucht“ nennt Aufgaben, die vorher fertig sein müssen. Zusätzlich muss die vorige Stufe bestanden sein; nur 4 und 5 starten gemeinsam nach Stufe 3.

Für Stufe 0 und 1 steht unter „Prüfen“, wie wir das Ergebnis belegen. Für spätere Stufen ergänzen wir das zu ihrem Beginn, weil es auf den Erfahrungen davor aufbaut.

Ein Haken heißt gebaut und abgenommen. Steht unter einer offenen Aufgabe „Stand“, ist sie gebaut, und die Abnahme fehlt noch. Die Roadmap im README zählt beides als gebaut.

**Umfang, 30.12.2026:** Gebaut wird vorerst nur bis Stufe 6. Die Stufen 7 bis 9 sind zurückgestellt, von beiden entschieden. Vielleicht greifen wir sie in zwei bis drei Monaten wieder auf. Bis beide sie freigeben, fängt niemand eine Aufgabe daraus an.

**Aktuell:** Stufe 0, 0.1 bis 0.5 und 0.7 sind erledigt, vorgezogen auch 1.4 (Justin). 0.6, 1.1, 1.2 und 1.13 sind seit dem 25.12.2026 ebenfalls erledigt, 6.6 seit dem 27.12.2026, 2.4, 6.8, 6.9, 6.11 und 6.12 seit dem 01.01.2027. Gebaut, aber noch nicht abgenommen sind 1.3, 1.5, 1.7, 1.8, 1.12, 2.1, 2.3, 2.5, 2.7, 2.8, 2.9, 3.2, 3.3, 3.4, 4.2, 5.1, 5.2, 5.3, 5.4, 6.1, 6.3 und 6.7. Leandro hat 1.2, 1.3, 1.6, 1.9, 2.2, 2.6, 3.1 und 3.5 vorgezogen. Als Nächstes für Justin: Puls von der Watch in 4.2, danach der Rest von 4.1. Als Nächstes für Leandro: den Vergleich mit Garmin Connect in 1.11 abschließen, frühestens am 03.01.2027. 6.1 und 6.3 sind vorgezogen und gebaut, Justin holt den eigenen Angriffstest (6.2) nach.

## Stufe 0: Techniktest

Beweisen, dass die Daten der Apple Watch kostenlos und richtig ankommen.

- [x] **0.1 · Beide · Offene Fragen klären.** Geräte, Wunschmodule und Datenschutz besprechen, Antworten schriftlich festhalten. *Braucht: nichts*
  - Erledigt am 22.12.2026: Fragen 1 bis 6, Freigabe von SPEC und Plan, Abgleich mit Justins zwei Dateien (Punkt H).
  - Prüfen: In `docs/offene-fragen.md` ist jede bis 0.2 nötige Frage beantwortet. SPEC und Plan sind freigegeben.
- [x] **0.2 · Justin · GitHub und Vercel einrichten.** Repo mit leerer Web-App, beide haben Zugriff, die Testseite ist online. *Braucht: 0.1*
  - Erledigt am 22.12.2026: öffentliches Repo in der Organisation Leosen03, beide sind Admin, Schutzregel für `main`, Schlüssel-Suche, Web-App, Vercel bei Justin. Die Testseite öffnet auf beiden Handys, alle Prüfungen startet `npm run check`.
  - Prüfen: Testseite öffnet auf beiden Handys. Ein Befehl führt alle Prüfungen aus und steht in `SPEC.md`.
- [x] **0.3 · Leandro · Datenbank anlegen.** Zwei Supabase-Projekte in der EU: eins zum Testen, eins für echte Daten. *Braucht: 0.1*
  - Anleitung: `docs/supabase-einrichten.md`, Schritt 1.
  - Prüfen: Beide Projekte zeigen eine EU-Region, kein Bezahltarif aktiv, keine Zugangsdaten im Repo.
- [x] **0.4 · Justin · Kurzbefehl nur lesen lassen.** Er zeigt Schritte, Ruhepuls, HRV und Schlaf auf dem iPhone an, ohne etwas zu senden. *Braucht: 0.1*
  - Erledigt am 22.12.2026: Alle vier Werte erscheinen für gestern. Schritte, Ruhepuls und Schlaf stimmen mit Health überein, HRV ist am Diagramm abgeschätzt. Anleitung: `shortcuts/anleitung-0.4.md`.
  - Beachten: Bei gesperrtem iPhone sind Health-Daten nicht lesbar. Beim Test muss es entsperrt sein.
  - Prüfen: Alle vier Werte erscheinen für gestern. Schritte zählen Handy und Uhr nicht doppelt.
- [x] **0.5 · Leandro · Empfang bauen.** Adresse nimmt erfundene Testwerte an und lehnt Anfragen ohne Schlüssel ab. *Braucht: 0.2, 0.3*
  - Erledigt am 22.12.2026: automatische Tests grün, lokal gegen `health-test` geprüft. Online mit erfundenen Werten: gültiger Schlüssel 200 mit vier Werten, ohne und mit falschem Schlüssel 401.
  - Prüfen: Automatische Tests mit den Dateien aus `contracts/fixtures`: gültig 200, ohne Schlüssel 401, falsche Form 422, unmöglicher Wert abgelehnt und gemeldet.
- [x] **0.6 · Justin · Kurzbefehl senden lassen.** Echte Werte kommen an, drei Tage lang mit Apple Health vergleichen. *Braucht: 0.4, 0.5*
  - Erledigt am 25.12.2026, von Justin vorzeitig beendet: Ruhepuls, HRV und Schlaf haben den Vergleich bestanden. Die Schritte haben nach der Korrektur an zwei Tagen gepasst, der dritte Vergleich entfällt.
  - Prüfen: Protokoll nach `docs/pruefprotokoll-0.6.md`, ausgefüllt außerhalb des Repos.
- [x] **0.7 · Beide · Zusammenarbeit testen.** Jeder ändert eine Kleinigkeit, der andere prüft sie, danach geht sie online. *Braucht: 0.2*
  - Erledigt am 22.12.2026 mit den Pull Requests 2, 4 und 7, siehe „Weg einer Änderung“ in `docs/decisions.md`.
  - Prüfen: Eine Änderung von Leandro und eine von Justin sind online. Der Weg dorthin steht in `docs/decisions.md`.

**Fertig, wenn:** Schritte, Ruhepuls, HRV und Schlaf stimmen an drei Tagen mit Apple Health überein.
**Stopp-Regel:** Fehlt ein Wert, planen wir ihn über den Komplettexport ein, bevor es weitergeht.

- [x] **Stufe 0 bestanden**, Testdaten in Justins Konto übernommen
  - Bestanden am 25.12.2026, von Leandro bestätigt. Statt die Testdaten zu löschen, haben wir die Werte in Justins Konto übernommen.

## Stufe 1: Fundament

Eine App auf beiden Handys, die sich jeden Tag selbst mit Daten füllt.

- [x] **1.1 · Beide · Datenformat festlegen.** Namen, Einheiten und Tabellen gemeinsam durchgehen und beschließen. *Braucht: 0.6*
  - Erledigt am 25.12.2026: Beschlossen, siehe `docs/decisions.md`.
  - Prüfen: `contracts/` steht auf „beschlossen“, Justin hat C und D bestätigt, E ist entschieden.
- [x] **1.2 · Leandro · Tabellen und Zugriffsrechte.** Jeder kommt nur an eigene Daten. *Braucht: 1.1*
  - Erledigt am 25.12.2026, vorgezogen: In beiden Projekten ausgeführt und dort geprüft. Messwerte, Quellen und Eindeutigkeit stimmen mit dem Beschluss aus 1.1 überein.
  - Prüfen: Automatische Tests versuchen Lesen, Schreiben, Ändern und Löschen mit dem falschen Konto und ohne Anmeldung, für jede Tabelle.
- [ ] **1.3 · Leandro · Anmeldung.** Zwei Konten mit Passwort, neue Registrierungen gesperrt. *Braucht: 1.2*
  - Stand: vorgezogen, Code und Tests fertig. Registrierung in beiden Projekten gesperrt und geprüft, Anmeldung online und auf dem iPhone klappt. Danach auf Passwort ohne Code umgestellt, auch in beiden Projekten. Die Bremse gegen Raten in der Firewall von Vercel ist an und geprüft (siehe `docs/anmeldung-einrichten.md`). Offen: Justins Konto.
  - Prüfen: Registrierung schlägt auch direkt über die Schnittstelle fehl. Ohne Anmeldung sind keine Daten lesbar.
- [x] **1.4 · Justin · App-Gerüst.** Navigation, hell und dunkel, gemeinsame Bausteine, Symbol auf dem Home-Bildschirm. *Braucht: 0.7*
  - Erledigt am 25.12.2026, vorgezogen vor den Abschluss von Stufe 0: automatisch getestet, auf dem iPhone vom Home-Bildschirm aus geprüft. Alle Bausteine zeigt die Vorschau unter `/bausteine`, in der echten App gibt es die Seite nicht.
  - Beachten: Ein neues Modul bekommt seine Seite unter `app/<bereich>/<modul>/page.tsx`, sie ersetzt dann die Ankündigung. Liegt es an einer anderen Adresse, trägt man sie in `ui/bereiche.ts` als `href` ein, etwa für das Tagebuch.
  - Prüfen: Alle fünf Bereiche auf iPhone und PC erreichbar, auch per Tastatur und mit großer Schrift.
- [ ] **1.5 · Justin · Endgültiger Empfang.** Justin übernimmt den Code aus 0.5. Zweimal senden ergibt dasselbe Ergebnis. *Braucht: 1.2*
  - Stand 25.12.2026: Vorgezogen und gebaut. Teil 1: Bremse gegen zu viele Übertragungen, dazu Tests für sieben Tage auf einmal, doppeltes Senden und beide Zeitumstellungen. Das reicht für 1.7. Teil 2, die Schlafphasen: Die Datenbank ersetzt gesendete Nächte ganz, der Empfang nimmt sie an und lehnt unvollständige Nächte ab. „Health senden 5b“ schickt sie und kennt alle 166 Messwerte, die Kurzbefehle lesen können, siehe `shortcuts/anleitung-health-senden-5.md`. Auf Justins iPhone kommen die Phasen an. Teil 3 vom 26.12.2026: `health_values` nimmt alle übrigen Messwerte auf, je Stunde und je Tag. Der Server verlangt elf davon nach und nach, von Puls bis VO₂max. Die Tabellen stehen seit dem 26.12.2026 in beiden Projekten. Offen: der Vergleich mit echten Werten, siehe `shortcuts/plan-alle-werte.md`.
  - Beachten: Korrigiert Apple eine Nacht nachträglich, bleiben alte Phasen stehen, wenn wir nur überschreiben. Vorschlag für 1.1: Der Empfang ersetzt jede gesendete Nacht ganz.
  - Prüfen: Test sendet zweimal, auch gleichzeitig, und zählt die Datensätze. Tests für beide Zeitumstellungen.
- [x] **1.6 · Leandro · Schlüssel und Status.** Schlüssel erstellen und sperren, letzte Übertragung anzeigen. *Braucht: 1.3, 1.4*
  - Erledigt am 22.12.2026, vorgezogen vor 1.4: Migration in beiden Projekten ausgeführt und dort geprüft, Erstellen, Kopieren und Sperren klappen auf dem iPhone. Steht auf der Seite „Konto“ und zieht mit ihr in das App-Gerüst aus 1.4 um.
  - Prüfen: Gesperrter Schlüssel wird sofort abgelehnt. In der Datenbank steht kein Schlüssel im Klartext.
- [ ] **1.7 · Justin · Kurzbefehl fertigstellen.** Startet automatisch und schickt sieben Tage, beim ersten Mal 30. *Braucht: 1.5, 1.6*
  - Stand 25.12.2026: Gebaut und auf Justins iPhone eingerichtet, die letzten sieben Tage sind angekommen. Der Server nennt den fehlenden Tag, höchstens sieben zurück, dazu kommt die letzte Nacht. Die 30 Tage beim ersten Mal übernimmt der Import (2.1). Offen: drei Tage ohne Zutun, siehe `shortcuts/anleitung-1.7.md`.
  - Beachten: Als Auslöser eignet sich das Öffnen einer App, die man morgens immer nutzt. Dann ist das iPhone entsperrt.
  - Prüfen: Läuft drei Tage ohne Zutun. Nach einem Tag ohne Internet ist die Lücke gefüllt.
- [ ] **1.8 · Justin · Heute-Ansicht.** Schlaf, Ruhepuls, HRV, Schritte. Erholung mit Begründung, sobald 14 Tage Daten da sind. *Braucht: 1.4, 1.5*
  - Beachten: Drei Stufen (gut, normal, niedrig) im Vergleich zum eigenen Schnitt der letzten 30 Tage. Keine Punktzahl, sie würde mehr Genauigkeit vortäuschen.
  - Prüfen: Tests mit 13 und 14 Tagen, mit fehlendem Wert und ganz ohne Daten.
  - Stand 25.12.2026: Vorgezogen und gebaut, die automatischen Tests sind da. Auf dem iPhone läuft die Form flüssig, geprüft ohne Werte. Offen: Test mit echten Werten. Werte der letzten Nacht erst mit 1.7.
- [x] **1.9 · Leandro · Wöchentliche Sicherung.** Verschlüsselt auf Leandros PC. *Braucht: 1.2*
  - Erledigt am 23.12.2026: Läuft auf Leandros PC jeden Sonntag. Mit Justins Zustimmung einmal in `health-test` zurückgespielt, Anzahl und Inhalt der Zeilen waren gleich. Danach dort sofort gelöscht.
  - Prüfen: Einmal wirklich ins Testprojekt zurückgespielt, Anzahl der Datensätze stimmt. Danach dort wieder gelöscht.
- [ ] **1.10 · Beide · Sieben Tage Probebetrieb.** Justin vergleicht täglich drei Werte, Leandro prüft mit Testdaten, bis die Uhr da ist. *Braucht: 1.7, 1.8, 1.9*
  - Prüfen: Sieben Tage in Folge vollständig, keine doppelten Datensätze.
- [ ] **1.11 · Leandro · Garmin anbinden.** Server holt täglich Schlaf, Puls, HRV und Schritte, soweit Garmin sie liefert. *Braucht: 1.6 und die Uhr*
  - Stand 31.12.2026: Block A und B sind gebaut und automatisch getestet: verbinden und trennen unter „Konto“, Abruf beim Öffnen und einmal am Tag. Die SQL-Datei ist seit dem 31.12.2026 in beiden Projekten ausgeführt. Sichtbar wird es erst, wenn `GARMIN_SCHLUESSEL` in Vercel steht (`garmin/anleitung.md`, Schritt 2). Offen: der Vergleich über drei Tage und die Hinweistexte in `heute`, `schlaf` und `herz`, die Justin prüft. Die Uhr liefert alle vier Werte, die Liste liegt Justin als eigener Pull Request für `contracts/README.md` vor (Branch `l/1.11-vertrag`). Der Plan steht in `garmin/plan-1.11.md`. Mit dem echten Garmin lief bisher nur die Probe, der neue Abruf erst mit nachgestellten Antworten.
  - Stand 01.01.2027: Die Uhr ist in der echten App verbunden und liefert. Leandro hat die Werte vom 30.12.2026 bis 01.01.2027 mit Garmin Connect verglichen, alle stimmen. Vollständig mit allen vier Messwerten ist davon erst der 31.12.2026.
  - Als Nächstes: ab dem 03.01.2027 die Schritte vom 01.01. und alle vier Werte vom 02.01. vergleichen, dann sind drei volle Tage geprüft.
  - Für Block B beachten: Die Zeitzone kommt beim Verbinden vom Gerät. Vor dem Senden prüfen, ob die Eingabe wie ein Schlüssel aussieht. Garmin kann Schlaf, Schritte und Ruhepuls nachträglich ändern, wenn die Uhr spät synchronisiert, darauf beim Vergleich achten.
  - Beachten: Vor dem Erstellen des Schlüssels Garmins Zusatzbedingungen lesen. Zusätzlich zum täglichen Lauf beim Öffnen der App abrufen.
  - Prüfen: Liste, welche Werte Garmin liefert, steht in `contracts/README.md`. Drei Tage mit Garmin Connect vergleichen. Fehlende Werte zeigt die App als nicht verfügbar. Schlüssel liegt verschlüsselt und steht in keinem Protokoll.
- [ ] **1.12 · Leandro · Lesezugang.** Ein eigenes Programm, etwa ein Dashboard, liest die eigenen Werte. Eigener Schlüssel, nur lesen, sperrbar. *Braucht: 1.6 und 1.5, Teil 2 von Leandro*
  - Stand 25.12.2026: Neu dazugekommen, Justin ist einverstanden. Gebaut, veröffentlicht und auf dem iPhone getestet: `GET /api/read`, Schlüssel auf der Seite „Konto“, Format in `contracts/README.md`. Die SQL-Datei ist in beiden Projekten ausgeführt, nicht noch einmal ausführen. Leandro hat den Zugang am 25.12.2026 auch mit dem Dashboard getestet. Offen: die Ergänzung vom 26.12.2026 mit dem Dashboard.
  - Beachten: 9.3 kann dieselbe Grundlage nutzen, braucht aber einen Schlüssel mit weniger Werten. Neue Tabellen und Spalten verlangen eine Entscheidung, siehe `tasks/plan.md`.
  - Ergänzung vom 26.12.2026: Auf Justins Wunsch liefert der Lesezugang alle eigenen Daten, auch Tagebuch, Notizen und Gewohnheiten. Gebaut und automatisch getestet. `20270106000000_lesezugang_alles.sql` ist in `health-test` und `health-echt` ausgeführt und kontrolliert.
  - Prüfen: Nur eigene Werte, auch wenn beide am selben Tag welche haben. Der Schlüssel des Kurzbefehls kann nicht lesen, der Leseschlüssel nicht senden. Gesperrt heißt sofort gesperrt. Fotos, Schlüssel und Geräte kommen nirgends vor, Schätzungen nie zwischen Messungen.
- [x] **1.13 · Leandro · Uhr im Konto wählen.** Apple Watch oder Garmin, danach richten sich die Hinweise in der App. Dazu bekommt die Seite „Konto“ das Design der übrigen App. *Braucht: 1.6*
  - Erledigt am 25.12.2026: Veröffentlicht, automatisch und auf dem iPhone getestet. Die SQL-Datei ist in beiden Projekten ausgeführt, nicht noch einmal ausführen. Die Sicherung enthält die Uhr.
  - Beachten: Neue Hinweise auf den Kurzbefehl fragen vorher `getWatch()`. Mit 1.11 ändern sich die Hinweise für Garmin.
  - Prüfen: Ohne Auswahl ist alles wie vorher. Mit Garmin nennt die App den Kurzbefehl nur noch bei einem aktiven Schlüssel. Werte und Übertragungen bleiben immer sichtbar. Der andere merkt nichts von der Auswahl.
- [ ] **1.14 · Leandro · Startseite anpassen.** Jeder wählt, was auf „Heute“ steht, und sortiert es. *Braucht: 1.13*
  - Stand 27.12.2026, Wunsch von Leandro: Gebaut und automatisch getestet. Neu sind die Bausteine „Training heute“, „Gegessen“, „Trainingswoche“ und „Körpergewicht“. Ohne Auswahl bleibt „Heute“ wie bisher. Braucht `20270112000000_eigene_uebungen_startseite.sql` (`docs/supabase-einrichten.md`, Abschnitt 25), am 27.12.2026 in beiden Projekten ausgeführt.
  - Offen: Test auf dem iPhone, Justin prüft (seine Ordner `heute` und `ui`).
  - Prüfen: Der andere merkt nichts von der Auswahl. Ohne Internet geht nichts verloren. Ist die Auswahl nicht zu laden, wird sie nicht überschrieben.

**Fertig, wenn:** Sieben Tage lang fehlt kein Tag und nichts ist doppelt. Eine Sicherung wurde erfolgreich zurückgespielt. 1.11 beginnt, sobald die Uhr da ist. 1.11 bis 1.13 halten keine Stufe auf.
**Stopp-Regel:** Sieht einer Daten des anderen, wird nichts Neues gebaut, bis das behoben ist.

- [ ] **Stufe 1 bestanden**, Rest geschätzt

## Stufe 2: Schlaf, Herz und Archiv

Die komplette Vergangenheit importieren und Trends sichtbar machen.

- [ ] **2.1 · Justin · Import des Health-Exports.** Der PC liest die ZIP-Datei und lädt nur Tages- und Stundenwerte hoch. *Braucht: 1.10*
  - Stand: Vorgezogen, die Tageswerte (Schlaf, Ruhepuls, HRV, Schritte) und die Schlafphasen alter Nächte sind gebaut, unter Trends > Archiv. Nächte, die schon Phasen haben, bleiben unverändert. Schickte der Kurzbefehl eine Nacht zu früh und kam danach nichts mehr, fehlt ihr Ende auch nach dem Import. Ganz ersetzen kann sie nur eine Datenbankfunktion. Gelesen wird die Datei im Browser. Offen: der Vergleich mit Justins echtem Export.
  - Stand 31.12.2026: Auch die elf weiteren Messwerte (Puls, Kalorien, Blutsauerstoff und mehr) kommen aus dem Export nach `health_values`: alle Jahre als Tageswerte, die letzten 365 Tage auch je Stunde. Was der Kurzbefehl schon geschickt hat, bleibt unverändert. Dazu gibt es die Seite „Dein Tag“ unter Trends (Code in `heute/tag*`): ein Ring mit 24 Stunden, Blättern zwischen den Tagen und Kacheln mit dem üblichen Bereich. Es braucht keine Änderung an der Datenbank. Bekannte Grenzen: Der Puls im Schnitt zählt jede Stunde gleich, ältere Tage ohne Stunden zeigen deshalb nur den tiefsten und höchsten. Die Temperatur am Handgelenk zählt zum Tag des Einschlafens. Wer einmal nach und einmal vor Mitternacht einschläft, sieht für diesen Tag den Schnitt beider Nächte.
  - Beachten: Seit dem 25.12.2026 darf Justin den Export in der echten App hochladen. Alle Tage zählen nach deutscher Zeit, auf Reisen kann ein Wert am falschen Tag landen. Gewicht trägt man im Tracker ein (2.7), der Export bringt es nicht mit.
  - Prüfen: Die fünf Tage aus der Vorschau stimmen mit Apple Health überein. Zweimal hochladen ändert nichts.
- [x] **2.2 · Leandro · Diagramm-Bausteine.** Tag, Woche, Monat und Jahr. Gut lesbar auf iPhone und PC. *Braucht: 1.10*
  - Erledigt am 23.12.2026, vorgezogen vor 1.4 und 1.10: mit erfundenen Werten, auf dem iPhone getestet. Ansehen in der Vorschau unter `/diagramme`, in der echten App gibt es die Seite nicht. Nach 1.4 Farben und Abstände angleichen, sie stehen am Anfang von `diagramme/diagramme.module.css`.
  - Beachten: Die Bausteine laden keine Daten. Wer sie benutzt, übergibt höchstens einen Wert pro Tag, die Auswahl „von Hand vor Uhr“ passiert vorher. Die Stundenwerte brauchen noch ihre Tabelle. Ein anderer Zeitraum lässt sich nur mit Internet öffnen. Prozentwerte brauchen in 2.4 eine Obergrenze von 100 auf der Achse. Bei der Farbanpassung auch den schwachen Kontrast der Spanne prüfen (`--series-soft`).
  - Prüfen: Alle vier Ansichten auf iPhone und PC, auch per Tastatur und mit großer Schrift. Fehlende Werte bleiben Lücken. Tage mit Zeitumstellung haben 23 und 25 Stunden.
- [ ] **2.3 · Justin · Modul Schlaf.** Dauer, Phasen, Regelmäßigkeit, Schlafdefizit. *Braucht: 2.1, 2.2*
  - Stand 25.12.2026: Vorgezogen und gebaut, automatisch getestet: Dauer, Phasen jeder Nacht zum Antippen, Schlafkonto, Regelmäßigkeit, Schlafzeiten und Verlauf. Fehlende Phasen der letzten sieben Nächte holt der Empfang einmal nach. Die Phasen erscheinen auf Justins iPhone mit echten Werten. Offen: Vergleich einer Nacht mit Health, „Schlafzeiten“ ab 14 Nächten mit Phasen.
  - Alte Nächte: Der Import (2.1) bringt ihre Phasen mit. Unter „Verlauf“ stehen sie als Nordlicht für Woche, Monat und Jahr, in der Tagesansicht mit allen Phasen. Offen: Test auf dem iPhone mit Justins echtem Export.
- [x] **2.4 · Leandro · Modul Herz und Körper.** Puls, HRV, VO₂max, Blutsauerstoff, Temperatur, Blutdruck. *Braucht: 2.1, 2.2*
  - Stand 25.12.2026: Vorgezogen, Ruhepuls und HRV sind gebaut und automatisch getestet: eigener üblicher Bereich, Vergleich mit sonst, Verlauf, Apple und Garmin nie gemischt. Leandro hat es in der Vorschau getestet. VO₂max, Blutsauerstoff und Handgelenktemperatur kommen ab 1.5, Teil 3, in `health_values` an. Blutdruck misst die Uhr nicht, den müsste jemand eintragen.
  - Stand 01.01.2027: VO₂max, Blutsauerstoff und Temperatur stehen unter „Verlauf“, für Tag, Woche, Monat und Jahr. Ein Diagramm erscheint nur, wenn es im Zeitraum Werte gibt. Keine Änderung an der Datenbank, automatisch getestet. Blutdruck ist nicht dabei: Dafür bräuchte es ein Formular und eine eigene Entscheidung. Auf dem iPhone getestet, von Leandro am 01.01.2027 bestätigt.
  - Prüfen: Die Prozentachse endet bei 100. Die Temperatur steht am Tag des Einschlafens. Das andere Konto sieht nichts davon.
- [ ] **2.5 · Justin · Persönlicher Normalbereich.** Hinweis, wenn mehrere Werte gleichzeitig ungewöhnlich sind. Ohne Diagnose. *Braucht: 2.3, 2.4*
  - Stand 25.12.2026: Vorgezogen vor 2.3 und 2.4, mit Schlaf, Ruhepuls und HRV. „Heute“ zeigt einen Hinweis, wenn mindestens zwei davon am selben Tag zwei Standardabweichungen vom eigenen Schnitt abweichen, mindestens aber 45 Minuten, 3 Schläge oder 9 Millisekunden. Offen: Test auf dem iPhone und mit echten Werten.
  - Stand 01.01.2027: Weitere Messwerte kommen hier nicht dazu. Atmung, Temperatur und Blutsauerstoff treffen erst einen Tag nach dem Schlaf ein, zusammen auf einen Tag bezogen fehlten sie fast immer. Auffälligkeiten aus `health_values` gehören zu 2.9.
  - Prüfen: Ein einzelner auffälliger Wert, veraltete Werte und weniger als 14 Vergleichstage lösen keinen Hinweis aus. Seit 2.9 reicht ein einzelner, wenn er sehr weit weg liegt.
- [x] **2.6 · Leandro · Export und Löschen.** Jeder kann alle eigenen Daten herunterladen oder entfernen. *Braucht: 1.10*
  - Erledigt am 22.12.2026, vorgezogen vor 1.10: Migration in beiden Projekten ausgeführt und dort mit erfundenen Personen geprüft, das Herunterladen klappt auf dem iPhone. Steht auf der Seite „Konto“. Nach 1.4 den Download noch einmal als App vom Home-Bildschirm testen. Justins Werte aus Stufe 0 erreicht es erst, wenn sie zu Justins Konto gehören. Spätere Tabellen kommen mit ihrer Aufgabe dazu.
  - Prüfen: Die Datei enthält jede Tabelle mit persönlichen Daten. Nach dem Löschen ist nichts Eigenes übrig und vom anderen alles noch da.
- [ ] **2.7 · Justin · Weight Tracker übernehmen.** Justins fertiger Tracker kommt mit gleichem Aussehen in die App, samt Fotos und Messungen. *Braucht: 1.10*
  - Beachten: Umfänge aus Fotos schätzen entfällt, das würde API-Kosten verursachen. Von Hand eintragen geht weiter. Das Original bleibt in Betrieb, bis die Prüfung bestanden ist.
  - Stand 25.12.2026: Vorgezogen vor 1.10. Der Tracker ist in der App, jedes Konto hat eigene Werte und verschlüsselte Fotos. Automatisch getestet, alle Werte stimmen mit dem Original überein. Tabellen, Foto-Schlüssel und alle alten Messungen sind da, auch die aus der bisherigen Gewichts-App. Tägliches Wiegen geht direkt im Tracker, mit Zeiträumen im Diagramm. Offen: tägliches Wiegen auf dem iPhone testen. Schritte in `gewicht/anleitung.md`.
- [ ] **2.8 · Leandro · Garmin-Extras.** Body Battery, Stress und ältere Werte, soweit Garmin sie liefert. Hält die Stufe nicht auf. *Braucht: 1.11, 2.2*
  - Stand 01.01.2027: Body Battery, Stress, Blutsauerstoff und VO₂max sind gebaut und mit nachgestelltem Garmin getestet, sie stehen unter „Herz und Körper“. Details und Gründe: `garmin/plan-2.8.md`. Ältere Werte als 28 Tage sind nicht dabei, die Uhr ist neu. `20270129000000_garmin_extras.sql` ist seit dem 01.01.2027 in beiden Projekten ausgeführt und kontrolliert (`docs/supabase-einrichten.md`, Abschnitt 42), vorher wurde gesichert. Die Probe mit der echten Uhr lief am 01.01.2027: Body Battery und Stress kommen wie erwartet. Blutsauerstoff und VO₂max liefert Garmin bisher nicht, ihre Diagramme fehlen dann einfach. Offen für Leandro: drei Tage vergleichen.
  - Prüfen: Scheitern die weiteren Werte, kommen Schlaf, Ruhepuls, HRV und Schritte trotzdem an. Der laufende Tag fehlt. Nach „Trennen“ wird nichts mehr gespeichert.
- [ ] **2.9 · Leandro · Auffälligkeiten auf „Heute“.** Ungewöhnliche Werte stehen als Hinweis ganz oben auf der Startseite, etwa hoher Puls in der Nacht oder in Ruhe und starke Schwankungen. *Braucht: 2.4, 2.5*
  - Neu dazugekommen am 25.12.2026, Idee von Leandro. Erweitert den Hinweis aus 2.5, der erst bei mehreren auffälligen Tageswerten erscheint. „Heute“ gehört Justin, den Einbau dort sprechen wir ab.
  - Beachten: Puls in der Nacht und schnelle Schwankungen brauchen die Stundenwerte aus `health_values`. Ruhepuls, HRV und Schlaf gehen schon mit den Tageswerten.
  - Beachten: Die Werte kommen höchstens ein paar Mal am Tag an. Die App ist kein Notfallalarm und sagt das auch. Sie nennt Wert, Zeitpunkt und den eigenen Schnitt, keine Diagnose. Kein Hinweis heißt nicht, dass alles in Ordnung ist.
  - Geklärt am 01.01.2027: Grenzen und Rechtsfrage stehen in `tasks/plan-2.9.md`, die offene Frage auch in `docs/rechtsfragen.md` (Nr. 10). Leandro hat sich für die kleine Fassung entschieden: ohne Puls in der Nacht, feste Pulsgrenzen und schnelle Schwankungen.
  - Stand 01.01.2027: Gebaut und automatisch getestet. Ein Wert allein löst einen Hinweis aus, wenn er drei Standardabweichungen vom eigenen Schnitt abweicht, mindestens aber 60 Minuten, 4 Schläge oder 12 Millisekunden. Keine neue Tabelle. Auf dem iPhone getestet, von Leandro am 01.01.2027 bestätigt. Offen: Justin prüft (Ordner `heute`, Regel aus 2.5). Bei Leandro erscheint frühestens Mitte Januar 2027 etwas, vorher fehlen die 14 Vergleichstage.

**Fertig, wenn:** Justins Archiv ist am PC sichtbar. Fünf zufällige Tage stimmen mit Apple Health überein. Der Weight Tracker zeigt dieselben Werte wie das Original.

- [ ] **Stufe 2 bestanden**

## Stufe 3: Tagebuch und Gewohnheiten

Alles erfassen, was die Watch nicht messen kann.

- [x] **3.1 · Leandro · Schnelle Eingabe.** Stimmung, Energie, Stress, Koffein, Alkohol, Notiz und eigene Felder. *Braucht: 2.2*
  - Stand 26.12.2026: Ist auch die gröbste Stufe zu langsam, steht das Wasser still und zeichnet nur noch bei Änderungen. Das ergänzt Justins schnellere Stufen. Anlass war der Test „Eintrag anlegen, ändern und löschen“, der auf GitHub ohne Grafikkarte bis zu 30 Sekunden brauchte. Ob er dort jetzt schneller ist, zeigt erst der nächste Pull Request.
  - Erledigt am 23.12.2026, vorgezogen: Justin hat den Tabellen zugestimmt, sie sind in beiden Projekten angelegt und kontrolliert. Vorher in der Vorschau auf dem iPhone getestet. Die wöchentliche Sicherung enthält das Tagebuch. Die Kachel unter „Eintragen“ führt dorthin.
- [ ] **3.2 · Justin · Gewohnheiten und Ziele.** Serien, Wochenziele und Meilensteine. *Braucht: 2.5*
  - Stand 25.12.2026: Vorgezogen, bevor 2.5 abgenommen ist. Die Seite mit Jahresringen, Serien und Meilensteinen und der Abschnitt „Heute abhaken“ sind gebaut und getestet. Leandro hat die Tabellen geprüft, die SQL-Datei ist in `health-test` ausgeführt, dort nicht noch einmal ausführen. Auf Justins iPhone in der Vorschau getestet: Haken bleiben nach dem Neuladen da. Die Tabellen stehen auch in `health-echt`, die Kontrollabfrage stimmt. Seit dem 25.12.2026 online. Offen: in der echten App ansehen.
  - Beachten: Die Nummern bis `20270101000000` sind vergeben, die Tabellen brauchen eine spätere. Der Vorschlag baut seit dem 25.12.2026 auf der Fassung von 1.13 auf, „Alles löschen“ entfernt also auch Leseschlüssel und Uhr.
- [ ] **3.3 · Leandro · Mitteilungen.** Erinnerungen, die jeder einzeln an- und abschaltet. *Braucht: 3.1*
  - Stand 25.12.2026: Vorgezogen, die tägliche Erinnerung ist gebaut und automatisch getestet, die Tabellen stehen in beiden Projekten. Sichtbar wird sie erst mit den Schlüsseln in Vercel (`mitteilungen/anleitung.md`). Offen: Schlüssel eintragen, echte Mitteilung auf dem iPhone.
- [ ] **3.4 · Justin · Morgen und Abend.** Morgenbericht und kurzer Rückblick am Abend. *Braucht: 3.1, 3.2*
  - Stand 26.12.2026: Vorgezogen und gebaut, automatisch getestet. „Heute“ zeigt von 4 bis 12 Uhr eine Karte zum Morgenbericht (`/morgen`), ab 18 Uhr zum Rückblick (`/abend`). Neue Tabellen braucht es nicht. Regeln in `heute/plan-3.4.md`. Offen: Test auf dem iPhone, einmal morgens und einmal abends.
  - Beachten: Tagebucheinträge nach Mitternacht zählen zum neuen Tag. Der Rückblick gehört bis 4 Uhr noch zum vergangenen Tag und lässt sie weg.
  - Später: Die Erinnerung aus 3.3 öffnet das Tagebuch. Sie könnte abends zum Rückblick führen, das ist Leandros Ordner.
- [ ] **3.6 · Justin · Kugel.** Mehr Anreiz, täglich etwas einzutragen: Kugel, Serie und Entdeckung auf „Heute“. *Braucht: 3.2*
  - Stand 01.01.2027, Wunsch von Justin: gebaut. Sechs Bereiche (Tagebuch, Essen, Wasser, Gewohnheit, Training, Gewicht) füllen die Kugel, drei machen einen Tag voll. Ein voller Tag öffnet eine Entdeckung aus den eigenen Werten. Die Serie verträgt einen Pausentag pro Woche. Alles entsteht aus vorhandenen Einträgen, ohne neue Tabelle. Abschalten geht unter „Anpassen“. Offen: Test auf dem iPhone, Leandro prüft.
  - Beachten: Abzeichen gehören zu 9.2 und sind hier nicht dabei. Geladen werden 120 Tage, eine längere Serie heißt „mindestens“. Auf Reisen zählt für die Kugel der Tag in Berlin, wie überall auf „Heute“.
  - Prüfen: Jeder sieht nur die eigene Kugel. Zweimal dasselbe eintragen zählt einmal. Fällt etwas aus, bleibt der Rest von „Heute“ stehen.
- [x] **3.5 · Leandro · Atemübung und Meditation.** Timer, dessen Ergebnis im Tagebuch landet. *Braucht: 3.1*
  - Erledigt am 23.12.2026, vorgezogen: Justin hat den zwei neuen Spalten in `entries` zugestimmt, sie sind in beiden Projekten angelegt und kontrolliert. Vorher in der Vorschau auf dem iPhone getestet.

**Fertig, wenn:** Beide haben 14 Tage lang Einträge gemacht. Ein Eintrag dauert unter 15 Sekunden.

- [ ] **Stufe 3 bestanden**

## Stufe 4: Training

Trainings planen, erfassen und mit der Erholung verbinden. Läuft gleichzeitig mit Stufe 5.

- [ ] **4.1 · Justin · Übungen und Pläne.** Übungsliste mit Muskelgruppen, eigene Trainingspläne. *Braucht: 3.4*
  - Stand 26.12.2026: Vorgezogen, der Teil ohne neue Tabellen ist gebaut und automatisch getestet. Zwei fertige Programme mit je vier Tagen, „Gym“ und „Zuhause“ ohne Geräte, gut 100 Übungen und der Körper, auf dem die trainierten Muskeln glühen. Plan in `training/plan-4.1.md`. Dazu kam die Wahl des Ziels (Muskeln aufbauen oder abnehmen), und jede Übung wird im Video oder von einer Figur vorgemacht.
  - Stand 27.12.2026, Wunsch von Leandro: Eigene Pläne selbst bauen oder nach Ziel vorschlagen lassen (Muskeln aufbauen, abnehmen, halten), dazu Kalorien, Schritte und Läufe. Gebaut und automatisch getestet. `20270111000000_trainingsplaene.sql` (`docs/supabase-einrichten.md`, Abschnitt 24) ist seit dem 27.12.2026 in beiden Projekten ausgeführt, nicht noch einmal ausführen.
  - Behoben am 01.01.2027: Die Übungssuche zählt auch, was man vor dem fertigen Laden tippt oder ankreuzt.
  - Offen: Test auf dem iPhone. Eigene Übungen: 4.5.
- [ ] **4.2 · Justin · Training live.** Sätze, Gewichte und Pausentimer. Funktioniert auch ohne Internet. *Braucht: 4.1*
  - Stand 26.12.2026: Vorgezogen, die Uhr für Sätze und Pausen läuft, auch ohne Internet. Am Ende stehen die geschätzten Kalorien, und die Gewohnheit „Training“ hakt sich selbst ab. In der Pause trägt man Gewicht und Wiederholungen ein, vorausgefüllt vom letzten Mal. Das Training wird gespeichert, ohne Internet später von selbst, und steht mit allen Sätzen unter „Letzte Trainings“. Plan in `training/plan-4.2.md`.
  - Die Tabelle steht in `health-test` und `health-echt`. Offen: Test auf dem iPhone.
  - Stand 31.12.2026: Der Puls der Apple Watch kommt am nächsten Morgen von selbst zum Training: Kurve zum Durchziehen, Minuten je Höhe und gemessene Kalorien statt geschätzter. Auch unter Läufen. Braucht `20270128000000_puls.sql` (`docs/supabase-einrichten.md`, Abschnitt 41), in beiden Projekten ausgeführt. Unabhängig geprüft, Funde behoben. Offen: Test auf dem iPhone, Leandro prüft.
- [ ] **4.3 · Justin · Fortschritt.** Bestleistungen, geschätztes Maximum, Volumen pro Muskelgruppe. *Braucht: 4.2*
  - Stand 27.12.2026, Wunsch von Leandro: Fortschritt je Übung über 90 oder 365 Tage mit geschätztem Maximum, bewegtes Gewicht pro Woche, Empfehlung fürs nächste Gewicht und Kacheln auf der Trainingsseite. Gebaut und automatisch getestet. Bestleistungen und Volumen je Muskel kamen am 31.12.2026 dazu.
  - Stand 28.12.2026, Wunsch von Leandro: „Nächstes Mal“ nennt neben dem Gewicht auch Sätze und berechnete Wiederholungen, zum Beispiel „65 kg, 5 kg mehr, 3 × 8 Wdh.“. Das gilt für die Kachel, die Seite der Übung und das laufende Training. Gebaut und automatisch getestet. Offen: Test auf dem iPhone, Justin prüft.
  - Stand 31.12.2026: Bestleistungen je Übung mit den passenden Scheiben auf der Langhantel, Sätze je Muskel und Woche mit leuchtender Figur zum Durchziehen und Abspielen, und nach einem Rekord ein eigener Moment am Ende des Trainings. Der letzte Satz wird jetzt vor dem Speichern abgefragt, vorher galt ungefragt der Vorschlag. Keine neue Tabelle, alles gilt auch für alte Trainings. Unabhängig geprüft, Funde behoben. Offen: Test auf dem iPhone, Leandro prüft.
- [ ] **4.4 · Justin · Belastung und Strecken.** Wochenbelastung neben der Erholung, Laufstrecken aus dem Import. *Braucht: 4.3, 2.1*
  - Stand 31.12.2026: Gebaut. Belastung zeigt zwölf Wochen Trainingszeit neben der Erholung. Der Import holt Läufe mit ihrer Strecke aus dem Health-Export, gespeichert ist nur die Form ohne Ort. Die Tabelle steht in `health-test` und `health-echt`. Offen: Test auf dem iPhone, Leandro prüft.
- [ ] **4.5 · Leandro · Eigene Übungen.** Übungen ohne Bild selbst anlegen und wie alle anderen benutzen. *Braucht: 4.1*
  - Stand 27.12.2026, Wunsch von Leandro: Gebaut und automatisch getestet. Anlegen geht in der Übungsliste und im Baukasten. Umbenennen und ausblenden geht auf der Seite der Übung. Braucht dieselbe SQL-Datei wie 1.14.
  - Offen: Test auf dem iPhone, Justin prüft (sein Ordner).

**Fertig, wenn:** Justin hat zwei Wochen damit trainiert, ohne einen Satz zu verlieren. Leandro hat alles geprüft.

- [ ] **Stufe 4 bestanden**

## Stufe 5: Ernährung

Essen und Trinken schnell erfassen. Läuft gleichzeitig mit Stufe 4.

- [ ] **5.1 · Leandro · Lebensmittel und Barcode.** Scan über Open Food Facts, fehlende Produkte selbst anlegen. *Braucht: 3.5*
  - Stand 25.12.2026: Vorgezogen, Scannen, Eintippen, Nährwerte und eigene Produkte sind gebaut und automatisch getestet. Geschätzte Werte von Open Food Facts zeigt die App nicht. Leandro hat es in der Vorschau getestet, die Tabelle steht in beiden Projekten. Gefundene Produkte merkt sich die App noch nicht, dafür fehlt die Entscheidung zur Lizenz (ODbL).
  - Stand 26.12.2026: Justin hat die Suche nach Namen ergänzt: 7.140 amtliche Grundlebensmittel, auch offline, und Marken aus Open Food Facts. Treffer und Barcode-Funde lassen sich mit Menge und Tageszeit eintragen, zuletzt Gegessenes steht oben. Keine neue Tabelle. Offen: Prüfung durch Leandro (Lizenz, siehe `docs/decisions.md`) und Test auf dem iPhone.
  - Stand 01.01.2027: Das Plus einer Mahlzeit öffnet die Suche mit den Reitern Suche, Eigene und Rezepte, „Zuletzt gegessen“ zeigt auch Rezepte. Der Barcode-Knopf startet sofort die Kamera auf dem ganzen Bildschirm, ein Fund führt direkt zur Menge. Keine neue Tabelle. Scan: Auf dem iPhone getestet, von Leandro am 01.01.2027 bestätigt. Offen: Entscheidung zur Lizenz (oben).
  - Stand 02.01.2027: Justin hat Einheiten ergänzt. Jedes Produkt lässt sich in Scheiben, Stück, Dosen, Gläsern, Löffeln oder Portionen eintragen, Gramm und Milliliter bleiben. Zuerst gilt die Packungsangabe von Open Food Facts, sonst eine übliche Größe mit „etwa“ (`ernaehrung/einheiten.ts`). Gespeichert werden weiter g und ml, keine neue Tabelle. Offen: Prüfung durch Leandro und Test auf dem iPhone.
- [ ] **5.2 · Leandro · Tagesprotokoll.** Kalorien, Makros und Wasser mit eigenen Zielen. *Braucht: 5.1*
  - Stand 25.12.2026: Vorgezogen, die Seite mit Essen, Wasser, Tagessumme und eigenen Zielen ist gebaut, automatisch getestet und geprüft. Funde von Open Food Facts lassen sich seit dem 26.12.2026 eintragen, Leandro prüft noch die Lizenz (ODbL).
  - Stand 26.12.2026: Gestaltung an Startseite, Schlaf und Tagebuch angepasst, der Tag erscheint als Zitrusscheibe im Wasserglas. Herunterladen, Löschen und Lesezugang kennen das Tagesprotokoll. `20270107000000_tagesprotokoll.sql` ist in `health-test` und `health-echt` ausgeführt und kontrolliert (`docs/supabase-einrichten.md`, Abschnitt 20). Offen: Test auf dem iPhone, Prüfung durch Justin.
- [ ] **5.3 · Leandro · Rezepte.** Eigene Rezepte, Vorlagen und Einkaufsliste. *Braucht: 5.2*
  - Stand 26.12.2026: Rezepte aus eigenen Produkten, Eintragen in Portionen, eingetragene Rezepte als eine Zeile im Tag und die Einkaufsliste sind gebaut und automatisch getestet. Ein Rezept mit einer Portion dient als Vorlage. Herunterladen, Löschen und Lesezugang kennen Rezepte und Einkaufsliste. `20270108000000_rezepte.sql` ist in `health-test` und `health-echt` ausgeführt und kontrolliert (`docs/supabase-einrichten.md`, Abschnitt 22). Unabhängig geprüft am 26.12.2026, alle Funde behoben. Offen: Test auf dem iPhone, Prüfung durch Justin.
- [ ] **5.4 · Leandro · Koffein-Verlauf.** Geschätzte Restmenge bis zur Schlafenszeit. *Braucht: 5.2, 3.1*
  - Stand 26.12.2026: gebaut und automatisch getestet, steht im Tagebuch unter dem Formular, sobald Koffein eingetragen ist. Kein SQL nötig. Offen: Rechenweg bestätigen (`docs/decisions.md`), Test auf dem iPhone, Prüfung durch Justin.

**Fertig, wenn:** Leandro hat eine Woche vollständig erfasst. Justin hat alles geprüft.

- [ ] **Stufe 5 bestanden**

## Stufe 6: Freunde und Gruppen

Teilen, vergleichen und gegeneinander antreten.

**Umbau seit dem 27.12.2026:** Aus „zu zweit“ werden Freunde und Gruppen, siehe [Spezifikation](../SPEC-freunde-gruppen.md) und [Plan](plan-freunde-gruppen.md). 6.6 bis 6.17 ersetzen 6.1 und 6.3, die bis zum Umstieg in 6.13 online bleiben. Reihenfolge: Block A (6.6 bis 6.9), Block B (6.10 bis 6.13, dann 6.2), Block C (6.14 bis 6.17).

**Stand 27.12.2026:** Block A und B (6.6 bis 6.13) sind gebaut, unabhängig geprüft und seit Pull Request 71 online. `20270113000000_freunde.sql`, `20270114000000_gruppen.sql` und `20270115000000_freigaben_entfallen.sql` sind in `health-test` und `health-echt` ausgeführt und kontrolliert. Als Nächstes: Justins Angriffstest 6.2, jetzt gegen die Gruppen, und Block C ab 6.14 in einer neuen Sitzung.
- **Zurück zur App vor den Gruppen** geht nicht mehr ohne Weiteres: Ihr fehlen Tabelle und Funktion der alten Freigaben.
- **Vor dem Öffnen der Registrierung (6.14):** `20270116000000_zugang.sql` läuft, bevor auf dem Server `REGISTRIERUNG` gesetzt wird, zuerst in `health-test`, dann nach einer Sicherung in `health-echt` (`docs/supabase-einrichten.md`, Abschnitt 29). Sonst lässt sich die Einwilligung nicht speichern, und niemand kommt an seine Werte. Bis dahin läuft die App auch ohne die Datei.
- **Für Block C wichtig:** Die drei Dateien sind ausgeführt und bleiben, wie sie sind. Jede Änderung braucht eine neue Datei. Jede neue Funktion mit Besitzerrechten kommt mit einem Angriff in `OWNER_FUNCTIONS` (`tests/unit/zugriffsrechte.test.ts`), jede neue Tabelle in die Listen dort, in `lesezugang.test.ts` und in `supabase/sicherung.mjs`.
- **Gleichzeitige Zugriffe:** am 28.12.2026 in `health-test` mit zwei SQL-Fenstern und erfundenen Personen ausprobiert, keine Verklemmung (`docs/supabase-einrichten.md`, Abschnitt 27).
- **Browsertests nie neben anderen Tests laufen lassen.** Der Rechner ist dann überlastet, und es fallen Tests aus, die nichts mit der Änderung zu tun haben.
- **Offen:** Justins Zustimmung und Prüfung. Leandro hat am 27.12.2026 entschieden, ohne sie und vor dem Angriffstest 6.2 online zu gehen. Zeigt sich ein Leck, gehen die Gruppen wieder offline. Alles Weitere steht in der Spezifikation unter „Offen“ und hält Block A und B nicht auf.

- [ ] **6.1 · Leandro · Freigaben.** Pro Messwert, anfangs aus, jederzeit zurücknehmbar. *Braucht: 4.4, 5.4*
  - Stand 26.12.2026: vorgezogen und gebaut für Schritte, Schlafdauer, Ruhepuls und HRV. Trainingswerte aus 4.4 kommen später als weitere Messwerte dazu. `20270109000000_freigaben.sql` ist in `health-test` und `health-echt` ausgeführt und kontrolliert (`docs/supabase-einrichten.md`, Abschnitt 23). Unabhängig geprüft am 26.12.2026, kein Datenleck gefunden, alle Funde behoben. Offen: ob und wie das Gewicht freigegeben wird, Justins eigener Angriffstest (6.2), Test auf dem iPhone.
- [ ] **6.2 · Justin · Angriffstest.** Justin versucht, an nicht freigegebene Testdaten zu kommen. Gilt jetzt für Gruppen. *Braucht: 6.13*
  - Stand 30.12.2026: Automatische Angriffe auf jede Aktion, jede Seite und jede Adresse der App laufen bei jedem Pull Request mit (`tests/unit/angriff-app.test.ts`, `tests/e2e/angriff.spec.ts`), kein Leck gefunden. Den Versuch von Hand lässt Justin weg.
  - Vorab am 26.12.2026 automatisch angegriffen, mit 24 Versuchen lokal und einem Durchgang direkt in `health-test` (danach zurückgerollt). An nicht Freigegebenes kam keiner. Gefunden und behoben: Der Zurück-Knopf in der App zeigte einen schon zurückgenommenen Wert noch einmal. Leandro hat entschieden, dass die Freigaben damit online gehen (`docs/decisions.md`). Justins eigener Versuch steht aus. Zeigt sich dabei ein Leck, gehen sie wieder offline.
  - Der Versuch vom 26.12.2026 galt den alten Freigaben, die es seit 6.13 nicht mehr gibt. Die Gruppen hat Claude am 28.12.2026 vorab angegriffen, direkt in der Datenbank mit sieben erfundenen Personen: 775 Prüfungen in `health-test` (danach zurückgerollt) und 817 lokal, kein Fund. Zwei lokal absichtlich eingebaute Lücken hat der Angriff bemerkt. Die Gruppe teilte Schritte und Gewicht. Nicht dabei: der Weg über die App und ihre Adressen, die übrigen Messwerte und in `health-test` die Tabellen aus 6.14, die dort noch fehlen.
- [ ] **6.3 · Leandro · Vergleich.** Freigegebene Werte nebeneinander. *Braucht: 6.2*
  - Stand 26.12.2026: vorgezogen und gebaut, zeigt den Schnitt gemeinsamer Tage der letzten 30 Tage. Unabhängig geprüft, kein Datenleck gefunden, Funde behoben. Die Kachel in `ui/bereiche.ts` (Justin) führt zur Seite. Offen: Test auf dem iPhone, Prüfung durch Justin.
- [ ] **6.4 · Justin · Challenges.** Bestenliste und gemeinsame Ziele. *Braucht: 6.2*
  - Stand 30.12.2026: gebaut. Gegeneinander oder zusammen auf den Gipfel, 7, 14 oder 30 Tage, mit Schritten und Gym, Schlaf nur zusammen, weil es dafür laut Spezifikation keine Rangliste gibt. Wer mitmacht, entscheidet jede Person selbst, und nur sie sehen die Summen. `20270124000000_challenges.sql` ist am 30.12.2026 in beiden Projekten ausgeführt. Offen: Prüfung durch Leandro, Test auf dem iPhone.
- [ ] **6.5 · Justin · Pläne und Rezepte teilen.** Kopie für den anderen, das Original bleibt unverändert. *Braucht: 6.2*
  - Stand 31.12.2026: gebaut unter `/wir/plaene`, dazu ein Knopf direkt am eigenen Plan und Rezept. Man teilt eine Kopie mit einer Gruppe, andere übernehmen sie in ihre Pläne oder Rezepte, zurückziehen geht jederzeit. Eigene Übungen und die Angaben zum Rezept kommen mit, Fotos nicht. `20270125000000_teilen.sql` ist in beiden Projekten ausgeführt. Offen: Prüfung durch Leandro, Test auf dem iPhone.
- [x] **6.6 · Leandro · Tests auf langsamen Rechnern.** Die Testdatenbank entsteht schneller, kein Test bricht mehr wegen der Zeit ab. *Braucht: –*
  - Prüfen: `npm test` ist auf Leandros PC grün, ohne zusätzliche Angaben.
  - Stand 27.12.2026: Die 20 Datenbankdateien laufen nur noch einmal, jede Testdatei bekommt eine fertige Kopie (`tests/support/vorlage.ts`). Der Abbruch von 14 Testdateien ließ sich mit künstlicher Last nachstellen, danach blieb `npm test` unter derselben Last zweimal hintereinander grün. Die Zeitgrenzen greifen jetzt nur noch bei Hängern. Drei Browsertests waren aus anderen Gründen rot und sind behoben: Einer scheiterte jeden Sonntag am Datum, einer tippte, bevor die Seite fertig war, einer ließ der App kaum mehr Zeit, als sie bei einer Störung absichtlich wartet.
  - Fund für Justin: In der Übungsliste filtert die Suche nicht, wenn man tippt, bevor die Seite fertig geladen ist (`training/uebungsliste.tsx`). Nicht geändert.
- [ ] **6.7 · Leandro · Benutzername.** Wählen und ändern unter „Konto“ und „Wir“. *Braucht: 6.6*
  - Prüfen: Doppelte und ungültige Namen werden abgelehnt, auch direkt an der Datenbank. Herunterladen und Löschen umfassen das Profil.
  - Stand 27.12.2026: gebaut, `/konto/profil` und `/wir/freunde`. Dazu gehört `20270113000000_freunde.sql`, eine Datei für ganz Block A, am 27.12.2026 in beiden Projekten ausgeführt. Offen: Test auf dem iPhone.
- [x] **6.8 · Leandro · Profilbild.** Hochladen, zuschneiden, entfernen. Ohne Bild erscheinen die Anfangsbuchstaben. *Braucht: 6.7*
  - Prüfen: Das Bild liegt verschlüsselt in der Datenbank. Ein Fremder bekommt es nicht. Falsche oder zu große Dateien werden abgelehnt.
  - Stand 27.12.2026: gebaut, unter `/konto/profil`. Ausgeschnitten wird immer die Mitte, einen Ausschnitt wählen kann man nicht. Verschlüsselt wird mit demselben Schlüssel wie die Fotos im Gewicht-Tracker. Auf dem iPhone getestet, von Leandro am 01.01.2027 bestätigt.
- [x] **6.9 · Leandro · Freunde.** Suchen mit Vorschlägen, anfragen, annehmen, ablehnen, entfernen. *Braucht: 6.7*
  - Prüfen: Ohne Annahme keine Freundschaft. Die Suche verrät nur Namen. Gleichzeitige Anfragen ergeben eine Freundschaft.
  - Stand 27.12.2026: gebaut, unter `/wir/freunde`. Höchstens 20 offene eigene Anfragen. Freundschaft allein zeigt keine Gesundheitswerte. Auf dem iPhone getestet, von Leandro am 01.01.2027 bestätigt.
- [ ] **6.10 · Leandro · Gruppen, Regeln in der Datenbank.** Erstellen, einladen, beitreten, austreten, entfernen, umbenennen. *Braucht: 6.9*
  - Prüfen: Fünfte Person unmöglich. Messwerte lassen sich nicht ändern. Einladen geht nur bei Freunden. Leitung geht beim Austritt über.
  - Stand 27.12.2026: gebaut in `20270114000000_gruppen.sql`, am 27.12.2026 in beiden Projekten ausgeführt. In `health-test` lief der ganze Ablauf mit drei erfundenen Personen richtig, danach zurückgerollt (`docs/supabase-einrichten.md`, Abschnitt 27). Gleichzeitige Aufrufe einmalig mit echtem Postgres und mehreren Verbindungen geprüft, ohne Verklemmung. Die festen Tests kennen nur eine Verbindung und prüfen, dass gesperrt wird. Der Doppelversuch in `health-test` ist seit dem 28.12.2026 erledigt.
- [x] **6.11 · Leandro · Gruppen in der App.** Gründen, Einladung mit allen geteilten Messwerten, Mitglieder, Austritt. *Braucht: 6.10*
  - Prüfen: Vor „Beitreten und teilen“ stehen Mitglieder, Messwerte und der Hinweis auf spätere Mitglieder. „Freund entfernen“ nennt, dass gemeinsame Gruppen bleiben.
  - Stand 27.12.2026: gebaut und im nachgestellten iPhone- und PC-Browser geprüft. Auf dem iPhone getestet, von Leandro am 01.01.2027 bestätigt.
- [x] **6.12 · Leandro · Vergleich in der Gruppe.** Schritte, Schlaf, Ruhepuls, HRV, Gewicht und Gym für bis zu vier Personen. *Braucht: 6.10*
  - Prüfen: Nur vereinbarte Messwerte, beim Gewicht nur Zahl und Datum. Fremde, Eingeladene und Ausgetretene sehen nichts.
  - Stand 27.12.2026: gebaut (`compare_group` in `20270114000000_gruppen.sql`) und im nachgestellten iPhone- und PC-Browser geprüft. Einen Schnitt gibt es erst ab sieben Tagen, eigene Trainingspläne zählen mit Gewicht als Gym (`docs/decisions.md`). Die Quellenwahl je Tag steht dadurch an zwei Stellen, in `heute/werte.ts` und in der Datenbank, ein Test hält sie gleich. Die Anpassung von `contracts/README.md` ist zusammengeführt (Pull Request 75). Auf dem iPhone getestet, von Leandro am 01.01.2027 bestätigt.
- [ ] **6.13 · Leandro · „Wir“ und Umstieg.** Neue Seite „Wir“, Symbol für Freunde mit Punkt, alte Freigaben und Texte „für zwei“ entfallen. *Braucht: 6.8, 6.11, 6.12*
  - Prüfen: Ablauf mit zwei bis vier Konten auf iPhone und PC. Ohne Freunde geht alles Übrige wie bisher. Justin prüft die Änderungen in `ui`.
  - Stand 27.12.2026: gebaut. Freigaben, alter Vergleich und `ui/zwei-kreise.tsx` sind aus der App entfernt. `20270115000000_freigaben_entfallen.sql` hat die Datenbank am 27.12.2026 in beiden Projekten aufgeräumt (`docs/supabase-einrichten.md`, Abschnitt 28). In `ui` geändert: `bereiche.ts`, `rahmen.tsx`, `rahmen.module.css`, `bausteine.module.css` und `symbole.tsx`. Offen: Test auf dem iPhone, Ablauf mit zwei echten Konten, Justins Prüfung und seine Zustimmung zur neuen Tabellenliste in `contracts/README.md`.
- [ ] **6.14 · Leandro · Registrierung mit Einladungscode.** Mindestalter und Einwilligung, höchstens 20 Konten. *Braucht: 6.7*
  - Prüfen: Ein Code gilt genau einmal und sieben Tage. Registrieren an der App vorbei bleibt gesperrt.
  - Stand 27.12.2026: gebaut, `/registrieren`, `/einwilligung` und `/konto/einladen`. Dazu gehört `20270116000000_zugang.sql`, seit dem 28.12.2026 in beiden Projekten (`docs/supabase-einrichten.md`, Abschnitt 29). Codes und Registrierung bleiben aus, bis auf dem Server `REGISTRIERUNG=offen` steht. Ab dann fragt die App jeden nach der Einwilligung, auch Leandro und Justin. Der Text ist ein Entwurf. In `ui` geändert: `rahmen.tsx`, in `import`: eine Meldung in `import.tsx`. Unabhängig geprüft am 28.12.2026, alle sechs Funde behoben, der wichtigste: Der Datei-Import fragte nicht nach der Einwilligung. Offen: das Anlegen am echten `health-test` ausprobieren, Test auf dem iPhone, Justins Prüfung.
  - Hingenommen: Wer einen gültigen Code hat, kann damit ausprobieren, ob es zu einer E-Mail-Adresse ein Konto gibt.
  - Für 6.17: Gehört der Nachweis der Einwilligung nach dem Löschen aufbewahrt? Zurzeit verschwindet er mit.
- [ ] **6.15 · Leandro · Konto vollständig löschen.** Samt Anmeldung, Freundschaften und Gruppen. Sicherungen verschwinden nach 30 Tagen. *Braucht: 6.10*
  - Prüfen: Keine Zeile bleibt übrig. Ein altes Zugriffstoken kann danach nichts mehr speichern.
  - Stand 28.12.2026: gebaut, `/konto/entfernen`, bestätigt mit dem Passwort. Dazu gehört `20270117000000_konto_loeschen.sql`, seit dem 28.12.2026 in beiden Projekten (`docs/supabase-einrichten.md`, Abschnitt 30). Alte Sicherungen löscht das Skript jetzt selbst, seit dem 01.01.2027 auch auf Leandros PC: Skript ausgetauscht, eine Sicherung von Hand gelungen (`docs/sicherung.md`). Gleichzeitiges Speichern, Anmelden und Löschen einmalig mit echtem Postgres 17 und mehreren Verbindungen geprüft, es blieb nichts übrig. Offen: Ausprobieren am echten `health-test`, Test auf dem iPhone, Justins Prüfung.
  - Fund, nicht geändert: „Daten herunterladen“ brauchte bei 500.000 Werten 6 bis 13 Sekunden, Supabase bricht nach 8 ab. Gehört zu den Grenzen in 6.16.
- [ ] **6.16 · Leandro · Datenschutz und Grenzen.** Kurze Datenschutzseite, Speichergrenze je Konto, Bremse für mehrere Nutzer. *Braucht: 6.14, 6.15*
  - Prüfen: Verbrauch je Konto gemessen. Der Text nennt jeden Dienst, der Daten bekommt.
  - Geändert am 28.12.2026: Die App bleibt privat und nur für Freunde, deshalb kein Impressum und keine lange Datenschutzerklärung (`docs/decisions.md`).
  - Dazugekommen am 28.12.2026: **Nur Leandro und Justin laden ein.** Gebaut ist es seit 6.14 für alle. Zu ändern: die Regel fürs Anlegen in `invite_codes` in einer neuen Datenbankdatei, „Jemanden einladen“ auf `/konto`, `/wir/freunde` und `/konto/einladen`. Wer einladen darf, steht nur in der Datenbank und wird dort von Hand eingetragen, nie im Code, denn das Repo ist öffentlich. Muss fertig sein, bevor `REGISTRIERUNG` auf `offen` steht.
  - Prüfen: Ein drittes Konto kann keinen Code anlegen, auch nicht direkt an der App vorbei, und sich nicht selbst zum Einladen berechtigen.
  - Aus der Prüfung von 6.10: Es gab noch keine Höchstzahl an Gruppen und offenen Einladungen je Person.
  - Stand 28.12.2026: gebaut, `/datenschutz`, dazu `20270118000000_grenzen.sql`, seit dem 28.12.2026 in beiden Projekten (`docs/supabase-einrichten.md`, Abschnitt 31): Einladen nur mit Vermerk in der Datenbank, höchstens 10 Gruppen, 20 offene Einladungen und 20 MB Fotos je Person. Unabhängig geprüft, alle sechs Funde behoben, die wichtigsten: Die Fotogrenze hätte das Zurückspielen einer Sicherung abgebrochen, und bei vollem Platz ließ sich die Messung nicht ohne Foto speichern. Außerhalb der eigenen Ordner geändert: `ui/rahmen.tsx` (eine Zeile), `gewicht/speicher.ts` und `public/gewicht/tracker.js`. Offen: Test auf dem iPhone, Justins Prüfung, **Bremse in der Firewall auf 100 stellen (Justin, `docs/anmeldung-einrichten.md`)**.
  - „Daten herunterladen“ mit 500.000 Werten bleibt unverändert: So viel käme erst nach mehr als zwölf Jahren zusammen.
- [ ] **6.17 · Beide · Freischaltung.** Rechtliche Prüfung (die Fragen stehen in `SPEC-freunde-gruppen.md` unter „Offen“), Tarife, Überwachung, Startliste. Danach das erste fremde Konto. *Braucht: 6.2, 6.13, 6.16*
  - Prüfen: Alle Punkte unter „Fertig, wenn“ in `SPEC-freunde-gruppen.md` sind erfüllt.
  - Stand 28.12.2026: vorbereitet, nichts geöffnet. Startliste, Ablauf, Rückweg und Datenpanne stehen in `docs/freischaltung.md`, die Fragen für die rechtliche Prüfung in `docs/rechtsfragen.md`. Gebaut sind `/api/status` und die stündliche Abfrage über GitHub (`.github/workflows/status.yml`, gemeinsamer Ordner, Justin prüft). **Hält alles auf:** Vercels Vertrag zum Datenschutz gilt nicht für den Gratis-Tarif und schließt Gesundheitsdaten aus. Offen ist alles in der Startliste.

**Fertig, wenn:** Alle Freigabe-Tests bestehen. Eine Rücknahme wirkt sofort.
**Stopp-Regel:** Ohne bestandenen Angriffstest geht keine Freigabe online.

- [ ] **Stufe 6 bestanden**

## Umbau: Neuer Aufbau

Fünf Bereiche mit Tabs, ein Tagebuch, das den Tag über offen bleibt, neue Ernährung und Trainingsübersicht. Siehe [Spezifikation](../SPEC-neuer-aufbau.md) und [Plan](plan-neuer-aufbau.md).

**Stand 30.12.2026, abends:** Von Leandro freigegeben. Alle fünf Blöcke sind gebaut, unabhängig geprüft und online, ihre Datenbankdateien (`20270119000000` bis `20270123000000`) sind in `health-test` und `health-echt` ausgeführt und kontrolliert. Deshalb sind die Aufgaben noch nicht abgehakt: Es fehlen der Test auf dem iPhone und Justins Blick darauf, siehe unten „Noch offen“. Leandro lässt alle Aufgaben bauen, auch die in Justins Ordnern. Fertige Blöcke führt er selbst zusammen, Justin sieht sie im Pull Request und kann auch danach widersprechen. Diese Aufgaben zählen nicht zur Roadmap der Stufen 0 bis 9. Für jede gilt zusätzlich: `npm run check` ist grün, Test auf dem iPhone, der andere prüft.

**Block A: Navigation**

- [ ] **U1 · Leandro · Leiste und Tabs.** Fünf neue Bereiche, Tabs oben, Weiterleitung von `/eintragen`, „Labor“ entfällt. *Braucht: nichts*
  - Prüfen: Jede heutige Adresse führt noch zum richtigen Inhalt. Bereich und Tab sind auf jeder Seite richtig markiert, auch mit Tastatur und Screenreader. Ab 320 Pixel und bei größter Schrift läuft nichts über.
  - Ordner: `ui`, `app`, `tests`.
  - Stand 30.12.2026: Gebaut und automatisch getestet, auf dem Branch `l/u1-navigation`. „Rezepte“ und „Läufe“ erscheinen erst mit Block C und D, vorher führten die Tabs ins Leere. „Labor“ ist entfernt. Es fehlt der Test auf dem iPhone.
  - Offen seit 30.12.2026: Auf dem iPhone schnell zwischen Tabs und Bereichen wechseln. Unter Last kam ein Wechsel in WebKit, dem Browser des iPhones, bei etwa jedem siebzigsten Mal erst nach fünf Sekunden, obwohl der Server nach 0,2 Sekunden geantwortet hatte. Bis dahin zeichnete der Browser kein einziges Bild. Zeichnete er dauernd, trat es nie auf, in Chromium auch nicht. Ob es echte iPhones betrifft, ist offen. Manchmal scheitert daran ein Browsertest, der einen Wechsel erwartet.
- [ ] **U2 · Leandro · Texte und Wege.** Zurück-Links, Hinweise auf „Eintragen“, README und Entscheidung in `docs/decisions.md`. *Braucht: U1*
  - Prüfen: „Eintragen“ steht nirgends mehr als Name eines Bereichs. Kein Zurück-Link führt über eine Weiterleitung.
  - Stand 30.12.2026: Zurück-Links, Hinweise, README und Entscheidungen sind angepasst.
- [x] **Block A geprüft**, online
  - Stand 30.12.2026: `pruefer` fand nichts Kritisches, seine Funde sind behoben. Offen sind der Test auf dem iPhone und Justins Blick darauf.

**Block B: Tagebuch**

- [ ] **U3 · Leandro · Der Stand eines Tages.** Rechnet aus den Zeilen letzten Wert, Verlauf, Getränke und Summen. *Braucht: U1*
  - Prüfen: Mehrere Stufen am Tag ergeben den letzten Wert mit Verlauf. Alte Einträge mit mehreren Werten in einer Zeile stimmen. Mitternacht, Zeitumstellung und andere Zeitzone sind getestet.
  - Stand 30.12.2026: gebaut in `tagebuch/tag.ts`, auf dem Branch `l/u3-tagebuch`. Getestet mit Mitternacht, beiden Zeitumstellungen, New York und alten Zeilen mit mehreren Werten.
- [ ] **U4 · Leandro · Sofort speichern.** Ein Speicherweg für alle Eingaben, dazu der Name des Getränks in der Datenbank. *Braucht: U3*
  - Prüfen: Zweimal gesendet ergibt eine Zeile. Berichtigen innerhalb von zehn Minuten ändert die Zeile, danach entsteht eine neue. Ein fremdes Konto kommt an nichts. Herunterladen, Löschen, Sicherung und Lesezugang kennen den Namen.
  - Stand 30.12.2026: gebaut und automatisch getestet. `20270119000000_getraenke.sql` ist in beiden Projekten ausgeführt (`docs/supabase-einrichten.md`, Abschnitt 32). `contracts/` kennt den Namen als `drink`, das bestätigt Justin.
- [ ] **U5 · Leandro · Seite „Tagebuch“.** Der offene Tag, „Geändert“, letzte Tage, Ändern früherer Tage, passender Abend-Rückblick. *Braucht: U4*
  - Prüfen: Morgens Kaffee, mittags Espresso, beide stehen ohne „Speichern“ im selben Tag. Um Mitternacht beginnt bei offener App ein leerer Tag. Ohne Internet steht „Noch nicht gespeichert“ da und verschwindet, sobald es wieder geht. Im Speicher des Browsers liegt nichts.
  - Stand 30.12.2026: gebaut und automatisch getestet, auf dem Branch `l/u3-tagebuch`. Offen: Test auf dem iPhone.
- [x] **Block B geprüft**, online
  - Stand 30.12.2026: `pruefer` hat zweimal geprüft, seine Funde sind behoben. Der wichtigste: Ungespeichertes ging bei Wegen von der Seite still verloren. Die letzten Korrekturen (Zurück-Geste, Formulare, Zeitgrenze) hat er nicht mehr gesehen, sie sind nur getestet. Offen sind der Test auf dem iPhone und Justins Blick auf `contracts/`.
  - Auf dem iPhone besonders prüfen: ohne Internet etwas eintragen und zurückwischen. Und im Feld „Andere Menge in mg“ halb tippen und die App wechseln, daraus darf kein Eintrag werden.

**Block C: Ernährung**

- [ ] **U6 · Leandro · Mahlzeiten.** Frühstück, Mittagessen, Abendessen und Snacks statt Tageszeiten. *Braucht: U1*
  - Prüfen: Neue Einträge behalten ihre Mahlzeit, auch wenn die Uhrzeit nicht passt. Alte stehen nach Uhrzeit richtig. Kein Eintrag erscheint doppelt oder gar nicht.
  - Stand 30.12.2026: Gebaut und automatisch getestet. `20270120000000_mahlzeiten.sql` ist in beiden Projekten ausgeführt (`docs/supabase-einrichten.md`, Abschnitt 33). Der Lesezugang nennt die Mahlzeit, Justin muss der Änderung in `contracts/` noch zustimmen.
- [ ] **U7 · Leandro · Kalorientracker.** Woche, Ringe, Karte je Mahlzeit, Gewicht, Aktivität und Wasser wie im Entwurf. *Braucht: U6*
  - Prüfen: Suche, Barcode, eigene Produkte und Ziele sind erreichbar. Ohne Ziel und ohne Werte ist die Seite verständlich, nichts Fehlendes erscheint als 0. Verbrannte Kalorien ändern das Ziel nicht.
  - Stand 30.12.2026: gebaut und im nachgestellten iPhone- und PC-Browser geprüft, hell, dunkel, bei 320 Pixel und größter Schrift. Suche, Barcode und eigene Produkte liegen hinter dem Plus jeder Mahlzeit. Anders als im Entwurf steht unter jedem Tagesring die Zahl, und Pfeile führen in frühere Wochen. Die gezeichnete Scheibe ist entfernt. Offen: Test auf dem iPhone.
- [ ] **U8 · Leandro · Rezepte: neue Angaben.** Mahlzeit, Dauer und „Vegetarisch“ speichern. *Braucht: U6*
  - Prüfen: Alte Rezepte bleiben, wie sie sind. Die laufende App funktioniert auch mit der neuen Datenbankdatei. Es gibt nie ein halb gespeichertes Rezept.
  - Stand 30.12.2026: gebaut und mit echtem Postgres im Test geprüft. `20270121000000_rezeptangaben.sql` ist in beiden Projekten ausgeführt (`docs/supabase-einrichten.md`, Abschnitt 34). In `contracts/` geändert, Justin bestätigt es noch: `meal` in `foodLog`, `meal`, `minutes` und `vegetarian` in `recipes`. Offen: Test auf dem iPhone.
- [ ] **U9 · Leandro · Rezepte: Seite.** Suche, Filter und Reihen nach Mahlzeit, Eintragen in eine Mahlzeit, Einkaufsliste. *Braucht: U7, U8*
  - Prüfen: Rezepte ohne Angaben sind weiter zu finden. Ohne Treffer und ohne Rezepte steht da, was man tun kann.
  - Stand 30.12.2026: gebaut und im nachgestellten iPhone- und PC-Browser geprüft, hell, dunkel, bei 320 Pixel und größter Schrift. Rezepte ohne Mahlzeit stehen in einer eigenen Reihe. Statt eines Fotos steht bis U14 ein gezeichneter Teller da (`ernaehrung/teller.tsx`), sein Rand zeigt die Nährwerte. Am PC stehen die Karten untereinander statt in einer Reihe zum Schieben. Nach dem Eintragen geht es im Kalorientracker bei der Mahlzeit weiter. Offen: Test auf dem iPhone.
- [x] **Block C geprüft**, online
  - Stand 30.12.2026: `pruefer` hat U8 einzeln und danach den ganzen Block geprüft. Kritisches fand er nicht. Zwei wichtige Funde zu verlorenen Antworten beim Eintragen und die kleinen sind behoben, bis auf einen, den Leandro entscheidet: An einem Tag ohne Einträge steht wie im Entwurf „0“, die Woche darüber zeigt für ihn „–“.

**Block D: Training**

- [ ] **U10 · Leandro · Summen für Woche, Monat und Jahr.** Zeit, Workouts, Sätze und Wiederholungen. *Braucht: U1*
  - Prüfen: Mit der Hand nachgerechnet an erfundenen Trainings, auch über den Jahreswechsel. Auf dem Gerät Wartendes zählt genau einmal. Ein Jahr mit 700 Trainings ist in einer Sekunde da.
  - Stand 30.12.2026: Gerechnet und getestet in `training/summen.ts`, auf dem Branch `l/u10-training`. 700 Trainings mit je 27 Sätzen brauchen in der Testdatenbank 0,13 Sekunden, die fertige Seite höchstens 0,12, beides ohne den Weg durchs Netz.
- [ ] **U11 · Leandro · Trainingsübersicht.** Summen, eigene Workouts mit dem nächsten, letzte Trainings. Der Aufbau eines Tages zieht auf eine eigene Seite. *Braucht: U10*
  - Prüfen: Training starten, Plan wechseln, Tage und Ziel ändern gehen wie bisher. Alte Links mit Plan und Tag führen zum richtigen Workout.
  - Stand 30.12.2026: Gebaut und getestet auf dem Branch `l/u10-training`. Der Aufbau eines Tages liegt unter `/eintragen/training/workout`, alte Links mit `plan` leiten dorthin um. Nebenbei behoben: In Wochen über einen Monatswechsel schrieben Server und iPhone verschiedene Leerzeichen, dadurch ging ein früher Tipp verloren. Offen: Test auf dem iPhone.
- [ ] **U12 · Leandro · Läufe.** Eigener Tab, Strecke freiwillig. *Braucht: U10*
  - Prüfen: Ohne Strecke fehlen Distanz und Tempo, die Summe nennt, für wie viele Läufe sie gilt. Läufe, die schon auf dem Gerät warten, gehen weiter raus.
  - Stand 30.12.2026: Gebaut und getestet auf demselben Branch. `20270122000000_strecke.sql` ist in beiden Projekten ausgeführt (`docs/supabase-einrichten.md`, Abschnitt 35). Offen: Test auf dem iPhone.
- [ ] **U13 · Leandro · Übungen und Fortschritt.** Als dritter Tab. *Braucht: U11*
  - Prüfen: Alle Übungen, eigene Übungen und Fortschritt sind von dort erreichbar.
  - Stand 30.12.2026: Gebaut und getestet auf demselben Branch. Der Fortschritt steht als erste Zeile im Tab. Offen: Test auf dem iPhone.
- [x] **Block D geprüft**, online

**Block E: Rezeptfotos**

- [ ] **U14 · Leandro · Foto zum Rezept.** Hochladen, ersetzen, entfernen. *Braucht: U9*
  - Prüfen: Das Foto liegt verschlüsselt in der Datenbank, ein Fremder bekommt es nicht. Falsche und zu große Dateien werden abgelehnt. Rezept- und Gewichtsfotos teilen sich 20 MB. Zurückspielen einer Sicherung klappt trotzdem.
  - Stand 30.12.2026: gebaut, mit echtem Postgres im Test und im nachgestellten iPhone- und PC-Browser geprüft. Das Foto wählt man unter „Rezept ändern“, bei einem neuen Rezept also nach dem ersten Speichern. `20270123000000_rezeptfotos.sql` ist in beiden Projekten ausgeführt (`docs/supabase-einrichten.md`, Abschnitt 36). **Leandro muss die Sicherung auf seinem PC noch neu einrichten, sonst fehlen die Rezeptfotos darin.** `pruefer` hat alles geprüft und nichts Kritisches gefunden, seine Funde sind behoben. Offen: Test auf dem iPhone, dort vor allem ein Hochformat aus der Kamera mit voller Auflösung. Es muss richtig herum stehen und darf nicht abgelehnt werden.
- [x] **Block E geprüft**, online

**Abschluss am 30.12.2026:** Alle Blöcke zusammen einmal durchgegangen, im nachgestellten Browser mit erfundenen Werten: 16 Seiten, mit und ohne Daten, hell und dunkel, bei 320, 393 und 1280 Pixel. Nichts lief über, keine Seite meldete einen Fehler. Kaffee und danach Espresso standen ohne „Speichern“ am selben Tag, eine ohne Internet geschriebene Notiz war danach gespeichert. Das Ergebnis steht in `SPEC.md`. Auf der echten Seite war dafür niemand angemeldet.

**Noch offen:**

- **Leandro, iPhone:** schnell zwischen Tabs wechseln, ohne Internet etwas ins Tagebuch schreiben und zurückwischen, ein Essen und ein Rezept eintragen, ein Kamerafoto im Hochformat zu einem Rezept hinzufügen.
- **Leandro, PC:** Sicherung neu einrichten (`docs/sicherung.md`, Schritt 2).
- **Leandro entscheidet:** An einem Tag ohne Einträge zeigt der Kalorientracker „0“, die Woche darüber „–“.
- **Justin:** die neuen Felder in `contracts/` (`drink`, `meal`, `minutes`, `vegetarian`) und die Änderungen in `ui`, `training` und `gewicht`.

**Fertig, wenn:** Alle Punkte unter „Fertig, wenn“ in `SPEC-neuer-aufbau.md` sind erfüllt.

## Stufe 7: Claude als Coach

Fragen zu den eigenen Daten stellen, ohne Zusatzkosten.

**Zurückgestellt, 30.12.2026:** Vorerst bauen wir nur bis Stufe 6.

**Vor Beginn klären:** Leandro nutzt den Coach vorerst nicht. Bauen wir ihn trotzdem, bleibt er für jeden aus, bis er ihn selbst einschaltet.

- [ ] **7.1 · Leandro · Connector für Claude.** Liest nur Tageswerte des eigenen Kontos und kann nichts ändern. *Braucht: 6.3*
  - Beachten: Vor der ersten Nutzung prüft jeder in den Claude-Einstellungen, ob Chats zum Training verwendet werden dürfen.
- [ ] **7.2 · Leandro · Ein- und Ausschalter.** Eigener Schlüssel pro Person, sofort sperrbar. *Braucht: 7.1*
- [ ] **7.3 · Justin · Anweisungen für den Coach.** Wochenrückblick, Trainingsvorschlag, keine Diagnosen. *Braucht: 7.1*
- [ ] **7.4 · Justin · Kontrollfragen.** Zehn Fragen, deren Antworten wir vorher selbst ausrechnen. *Braucht: 7.2, 7.3*

**Fertig, wenn:** Zehn Kontrollfragen sind richtig beantwortet, jeweils mit den Werten dahinter.

- [ ] **Stufe 7 bestanden**

## Stufe 8: Zusammenhänge und Gesundheitsakte

Werte vergleichen und Gesundheitsdaten ordnen.

**Zurückgestellt, 30.12.2026:** Vorerst bauen wir nur bis Stufe 6. Die ganze Stufe wartet, auch die Experimente (8.2). Der Bereich „Labor“ ist aus der App entfernt. Wo die Module später stehen und ob die Experimente bleiben, klären wir vor dem Bau.

- [ ] **8.1 · Justin · Zusammenhänge.** Zwei Werte vergleichen, immer mit Zahl der Tage. Hinweis statt Beweis. *Braucht: 7.4*
- [ ] **8.2 · Justin · Experimente.** Zeitraum mit und ohne Änderung vergleichen. *Braucht: 8.1*
- [ ] **8.3 · Justin · Wetter.** Temperatur und Luftdruck als zusätzliche Werte. *Braucht: 8.1*
- [ ] **8.4 · Leandro · Symptome und Medikamente.** Verlauf und Erinnerungen, keine Empfehlungen. *Braucht: 7.4*
  - Beachten: Mitteilungen können ausbleiben. Die App sagt deutlich, dass Erinnerungen nur eine Hilfe sind.
- [ ] **8.5 · Leandro · Blutwerte, Impfungen, Termine.** Mit Verlauf und Referenzbereich aus dem Laborbericht. *Braucht: 8.4*
- [ ] **8.6 · Leandro · PDF für den Arzt.** Zeitraum und Inhalte selbst auswählen. *Braucht: 8.5*

**Fertig, wenn:** Ein Experiment ist ausgewertet und ein PDF-Bericht erstellt.

- [ ] **Stufe 8 bestanden**

## Stufe 9: Ausbau

Rückblicke, Erfolge und Widgets für den Home-Bildschirm.

**Zurückgestellt, 30.12.2026:** Vorerst bauen wir nur bis Stufe 6.

- [ ] **9.1 · Justin · Jahresrückblick.** Rekorde, Entwicklung und schönste Trainings. *Braucht: 8.2*
- [ ] **9.2 · Leandro · Erfolge.** Abzeichen für Serien, Ziele und Rekorde. *Braucht: 8.6*
- [ ] **9.3 · Leandro · Daten für Widgets.** Adresse liefert nur wenige Tageswerte. Eigener Schlüssel, nur lesen, sperrbar. *Braucht: 9.2*
- [ ] **9.4 · Justin · Widgets für das iPhone.** Erholung, Schlaf und Gewicht über die kostenlose App Scriptable. *Braucht: 9.1, 9.3*
  - Beachten: Gewicht nur auf dem Home-Bildschirm, weil andere den Sperrbildschirm sehen können. Der Schlüssel liegt im Schlüsselbund von Scriptable, nicht im Skript.
- [ ] **9.5 · Beide · Ideenliste durchgehen.** Zum Beispiel eine eigene iPhone-App als Experiment. *Braucht: 9.4*

**Fertig, wenn:** Die Widgets zeigen dieselben Werte wie die App. Danach entscheiden wir jede Idee einzeln.

- [ ] **Stufe 9 bestanden**
