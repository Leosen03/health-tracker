# Umsetzungsplan: Neuer Aufbau der App

**Status:** Von Leandro freigegeben am 30.12.2026. Leandro lässt alle Blöcke bauen, auch A und D in Justins Ordnern. Leandro führt fertige Blöcke selbst zusammen (entschieden am 30.12.2026). Justin sieht sie im Pull Request und kann auch danach noch widersprechen.
**Quelle:** [SPEC-neuer-aufbau.md](../SPEC-neuer-aufbau.md). **Aufgaben:** [todo.md](todo.md), Abschnitt „Umbau: Neuer Aufbau“, U1 bis U14. Was hier nicht steht, gilt weiter wie in [plan.md](plan.md).

## Ablauf

```
Block A  U1 Leiste und Tabs ── U2 Texte und Wege
Block B  U1 → U3 Rechnen je Tag → U4 Speichern → U5 Seite „Tagebuch“
Block C  U1 → U6 Mahlzeiten → U7 Kalorientracker
              U6 → U8 Rezepte: Angaben → U9 Rezepte: Seite
Block D  U1 → U10 Summen → U11 Übersicht → U13 Übungen
              U10 → U12 Läufe
Block E  U9 → U14 Rezeptfotos
```

- Block A kommt zuerst, weil alle anderen darauf aufbauen. Danach hängen B, C und D nicht voneinander ab.
- Jeder Block ist ein eigener Branch und Pull Request und geht für sich online. Nach jedem Block prüft `pruefer`, danach empfiehlt sich eine neue Sitzung.
- **Vor dem Zusammenführen von B bis E:** Die Datenbankdatei des Blocks ist in `health-test` und `health-echt` ausgeführt. Vercel stellt `main` von selbst online, ohne die neuen Spalten stünde dort eine Störung.

### Damit B, C und D gleichzeitig entstehen können

| Block | Branch | Datenbankdateien | Abschnitt in `docs/supabase-einrichten.md` | Testports |
|---|---|---|---|---|
| B | `l/u3-tagebuch` | `20270119000000_getraenke.sql` | 32 | `TEST_PORT=3310` |
| C | `l/u6-ernaehrung` | `20270120000000_mahlzeiten.sql`, `20270121000000_rezeptangaben.sql` | 33, 34 | `TEST_PORT=3410` |
| D | `l/u10-training` | `20270122000000_strecke.sql` | 35 | `TEST_PORT=3510` |
| E | `l/u14-rezeptfotos` | `20270123000000_rezeptfotos.sql` | 36 | `TEST_PORT=3410` |

- Alle zweigen von `l/u1-navigation` ab, E von C.
- **Gemeinsame Datenbankfunktionen** wie `export_my_data`, `delete_my_data` und `read_values` ergänzt jede Datei nur an ihrer Stelle, wie in `20270110000000_trainings.sql`. Wer sie ganz neu anlegt, wirft die Ergänzung eines anderen Blocks wieder heraus.
- **Neuer Tab:** Eintrag in `ui/bereiche.ts`, Seite mit `<Page tab="…">` und ein `loading.tsx` daneben. Persönliche Werte lädt die Seite, nie ein Layout darüber.
- In `tasks/todo.md` ändert jeder nur seine Aufgaben, in `docs/decisions.md` kommen Zeilen unten dazu.

## Architektur

### Navigation

`ui/bereiche.ts` bleibt die einzige Stelle, die den Aufbau kennt. Ein Bereich bekommt eine Liste `tabs`, jeder Tab hat Name, Adresse und seine Module. Die Adresse des Bereichs ist die seines ersten Tabs. Eine Funktion sagt zu jeder Adresse Bereich und Tab, daraus lesen Leiste, Tabs und Tests.

| Tab | Adresse |
|---|---|
| Heute: Übersicht, Trends | `/`, `/trends`. „Labor“ entfällt (30.12.2026) |
| Einträge: Tagebuch, Gewohnheiten, Atemübung | `/tagebuch`, `/eintragen/gewohnheiten`, `/eintragen/atemuebung` |
| Ernährung: Kalorientracker, Rezepte | `/eintragen/ernaehrung`, **neu** `/eintragen/ernaehrung/rezepte` |
| Training: Übersicht, Läufe, Übungen | `/eintragen/training`, **neu** `/eintragen/training/laeufe`, `/eintragen/training/uebungen` |
| Wir | `/wir` |

- Die Tabs zeichnet `Page` unter dem Titel, aber nur auf den Seiten der Tabs selbst. Unterseiten behalten ihren Zurück-Link.
- Es sind Links in einer Navigation mit `aria-current`, keine Knöpfe. So gehen Zurück, Lesezeichen und Screenreader wie gewohnt.
- Die Überschrift ist der Bereich, der Seitentitel im Browser der Tab.
- Die Markierung wandert sofort beim Antippen, wie heute schon in der Leiste. Jede Tab-Seite bekommt ein `loading.tsx`. Eine ganz vorgeladene Seite zeigte eine Störung noch, wenn alles wieder geht.
- Weiterleitungen: `/eintragen` → `/tagebuch`, `/tagebuch/[id]` → der Tag des Eintrags, `/eintragen/training?plan=…` → das Workout. Alle nur vorläufig (307), damit kein Browser sie sich für immer merkt.

### Tagebuch

| Teil | Aufgabe |
|---|---|
| `tagebuch/tag.ts` | Macht aus den Zeilen eines Tages den Stand: letzter Wert und Verlauf je Stufe, Getränke mit Uhrzeit, Summen, Notiz, eigene Felder. Reine Rechnung ohne Datenbank, vollständig einzeln getestet |
| `record()` in `tagebuch/aktionen.ts` | Der einzige Weg zum Speichern im Tagebuch: bewerten, abwählen, Getränk, Uhrzeit, Alkohol, Notiz, Feld |
| `tagebuch/senden.ts` | Schickt Änderungen der Reihe nach und wartet ohne Internet. Nur im Arbeitsspeicher |

- **Eine Eingabe, eine Zeile in `entries`.** Die Kennung entsteht im Browser. Kommt dieselbe Eingabe zweimal an, bleibt es eine Zeile.
- **Zeitpunkt des Tippens** geht mit und nicht der Zeitpunkt des Ankommens. Nur so landet eine Eingabe von 23:59 Uhr am richtigen Tag. Der Server lehnt Zeiten in der Zukunft ab.
- **Zehn Minuten:** Liegt die letzte Zeile mit dieser Stufe höchstens so weit zurück, wird sie geändert, sonst kommt eine neue. Das entscheidet der Server, damit zwei Geräte dasselbe Ergebnis ergeben.
- **Abwählen** leert die Stufe in allen Zeilen des Tages. Zeilen, in denen nichts mehr steht, werden gelöscht. Bricht das mittendrin ab, führt ein zweiter Versuch zum selben Ergebnis.
- **Konto:** Jede Änderung nennt das Konto, in dem sie getippt wurde, wie beim Timer. Meldet sich jemand anderes an, wird Wartendes verworfen.
- **Vergangene Tage** öffnen unter `/tagebuch?tag=2026-01-15` dieselbe Ansicht. Neues bekommt dort 12 Uhr, wie schon bei der Ernährung, und lässt sich in der Zeit ändern.
- **Tageswechsel:** `useToday()` aus `gewohnheiten/haken.ts` gibt es schon. Es merkt den neuen Tag auch bei offener App.
- **Abend-Rückblick:** Er zählt heute Einträge. Mit einer Zeile je Eingabe wäre die Zahl irreführend, deshalb nennt er künftig, was eingetragen ist.

### Ernährung

- `meal` im Tagesprotokoll: `breakfast`, `lunch`, `dinner`, `snack` oder leer. Leere Zeilen ordnet die Uhrzeit zu, diese Regel steht nur an einer Stelle und ersetzt `DAY_PARTS`.
- Suche, Scan, eigene Produkte und Rezepte tragen über das Plus einer Mahlzeit ein. Der Server liest Name und Nährwerte weiter selbst, der Browser nennt nur Produkt, Menge und Mahlzeit.
- Rezepte bekommen `meal`, `minutes` und `vegetarian`. Leer heißt nicht angegeben, „Vegetarisch“ schätzt die App nie aus den Zutaten.
- `save_recipe` bekommt eine zweite Fassung mit diesen Angaben. Die alte bleibt, bis die neue App online ist.
- Rezeptfotos: eigene Tabelle `recipe_photos`, verschlüsselt mit `gewicht/schloss.ts`. Der Browser verkleinert, der Server nimmt nur JPEG. Die Grenze von 20 MB zählt Rezept- und Gewichtsfotos zusammen.

### Training

- `training/summen.ts` rechnet Zeit, Workouts, Sätze und Wiederholungen eines Zeitraums. Aufwärmen, Dehnen und Ausdauer zählen nicht als Sätze, so wie sie heute nicht zur Last zählen. Aufs Handy gehen nur die Summen.
- Trainings, die ohne Internet noch auf dem Gerät warten, zählen mit, aber nie doppelt.
- **Übersicht** zählt alles außer eigenen Läufen, **Läufe** nur diese. Laufen am Ende eines Krafttrainings gehört zum Workout.
- Zeiträume kommen aus `diagramme/zeitraum.ts`, die Woche beginnt am Montag.
- Der heutige Aufbau mit Muskelfigur und Übungen eines Tages zieht unverändert nach `/eintragen/training/workout`. Dort liegt auch das Menü für Plan, Tage und Ziel.
- `distance_m` bei Läufen ist freiwillig. Trainings lassen sich nach dem Speichern nicht ändern, das bleibt so: Eine falsche Strecke heißt löschen und neu eintragen.

### Umstieg ohne Ausfall

Es gibt je eine Datenbankdatei für Block B, C, D und E. Jede ergänzt nur Neues, die laufende App stört das nicht. Leandro führt sie zuerst in `health-test` aus, dann nach einer Sicherung in `health-echt`, danach geht der Block online. Zurück geht jederzeit: Die alte App ignoriert die neuen Spalten.

Jede Datei ergänzt auch Herunterladen, Löschen und Lesezugang, die Rezeptfotos nur Herunterladen und Löschen. Neue Felder im Lesezugang ändern `contracts/`, das bestätigt Justin.

## Gestaltung

Die bestätigte Richtung gilt weiter: Karten, eine Aussage pro Karte, Werte auch als Wort. Maßgeblich ist Leandros Entwurf vom 30.12.2026.

- **Tabs:** Text ohne Symbole, der aktive fett mit Balken in der Akzentfarbe. Sie bleiben beim Scrollen oben stehen und passen ab 320 Pixel nebeneinander.
- **Ernährung** hat als einziger Bereich ein neues Aussehen: Tagesringe, vier Ringe für die Nährwerte, eine Karte je Mahlzeit. Farben und Schrift kommen aus `app/globals.css`. Kein Bild, Text oder Symbol aus Performall.
- **Tropfen** bleiben das Erkennungszeichen des Tagebuchs, mit einem Tropfen je Tag.
- **Bedienung:** Flächen mindestens 44 × 44 Punkte, alles mit Tastatur und Screenreader, größte Schrift, hell und dunkel, weniger Bewegung auf Wunsch. Ringe nennen ihren Wert immer auch als Zahl. „Geändert“ steht als Wort da, nicht nur als Symbol.

## Bedrohungsanalyse

| Stelle | Was schiefgehen kann | Gegenmaßnahme | Aufgabe |
|---|---|---|---|
| Tagebuch | Eine wartende Eingabe landet nach einem Kontowechsel beim Falschen | Konto geht mit und wird auf dem Server verglichen | U4 |
| Tagebuch | Fremde Kennung wird mitgeschickt, um eine Zeile zu ändern | Zugriffsregeln je Zeile wie bisher, Test mit falschem Konto | U4 |
| Tagebuch | Gesundheitswerte bleiben auf dem Gerät liegen | Wartendes nur im Arbeitsspeicher, Test sieht im Speicher des Browsers nach | U5 |
| Tagebuch | Sehr viele kleine Anfragen | Notiz speichert erst nach einer Pause, Änderungen gehen nacheinander | U5 |
| Tagesprotokoll, Läufe | Erfundene Mahlzeit oder Strecke | Server und Datenbank prüfen beide gegen feste Werte und Grenzen | U6, U12 |
| Rezeptfoto | Gefährliche oder riesige Datei | Größe und Dateianfang geprüft, fester Dateityp in der Antwort | U14 |
| Rezeptfoto | Fremder ruft das Bild ab | Zugriffsregeln je Zeile, Antwort ohne Zwischenspeichern, Angriffstest | U14 |
| Rezeptfoto | Aufnahmeort steckt im Bild | Verkleinern im Browser entfernt die Angaben, der Server lehnt Bilder mit solchen Angaben ab | U14 |

Es kommen keine neuen Dienste, Bibliotheken oder Empfänger von Daten dazu.

## Teststrategie

- **Rechnen:** Vitest für `tag.ts`, Mahlzeiten und Summen, mit Zeitumstellung, Mitternacht und leeren Tagen.
- **Datenbank:** Vitest mit echtem Postgres, mit eigenem und fremdem Konto.
- **Browser:** Playwright auf iPhone und PC. Mitternacht und zehn Minuten mit gestellter Uhr. Dazu ohne Internet, ohne Daten, doppelt gesendet.
- **Tests, die sich ändern:** `geruest.spec.ts` und `bereiche.test.ts` prüfen den neuen Aufbau. Rund 15 weitere Browsertests nutzen Links wie „Zurück zu Eintragen“ und werden angepasst. Jeder Schutzfall aus `tagebuch.spec.ts` bekommt sein Gegenstück für den offenen Tag.
- **Tests, die entfallen:** nur die drei zur gezeichneten Zitrusscheibe in `protokoll.spec.ts`, zusammen mit ihr.
- **Von Hand:** iPhone nach jedem Block.
- Browsertests laufen nie neben anderen Tests.

## Wer was macht

- **`umsetzer`:** U2, U7, U9, U11 bis U13, wenn die Rechnung dahinter steht.
- **Hauptgespräch:** U1, U3 bis U6, U8, U10, U14, Zusammenbau und Kontrolle.
- **`pruefer`:** U4, U8 und U14 sofort, dazu jeder Block.
- **`spezialist`:** nur falls etwas nach zwei Versuchen nicht klappt.

## Risiken

| Risiko | Was wir tun |
|---|---|
| Justin lehnt etwas ab oder ändert gleichzeitig `ui` und `training` | Justin weiß Bescheid und meidet diese Ordner bis zum Ende des Umbaus. Widerspricht er, ändern wir es in einem neuen Pull Request |
| Sofortiges Speichern verliert Eingaben bei schnellem Tippen oder schlechtem Netz | U3 und U4 zuerst, mit Tests für verlorene Antworten und Reihenfolge |
| Bewährtes im Training geht beim Umziehen kaputt | Der Aufbau eines Tages zieht unverändert um, seine Tests laufen weiter |
| Ein alter Link führt ins Leere | Liste aller heutigen Adressen als Test |
| Jahressumme lädt langsam | In U10 mit 700 erfundenen Trainings messen, höchstens eine Sekunde |

## Offen

Die Punkte aus [SPEC-neuer-aufbau.md](../SPEC-neuer-aufbau.md#offen) gelten weiter.
