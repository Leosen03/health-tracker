<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/titel-dunkel.webp">
  <img src="docs/bilder/titel-hell.webp" width="100%" alt="Health Tracker. Zwei Uhren, eine App. Drei Ansichten der App mit erfundenen Werten. Links der Schlaf: ein voller Mond, 8:10 Stunden, darunter die Phasen der Nacht als Säulen. In der Mitte „Heute“: oben der Rückblick mit der Sonne auf ihrem Bogen, darunter zeigt eine leuchtende grüne Form die Erholung „Gut“. Rechts das Tagebuch mit leuchtenden Tropfen in fünf Farben.">
</picture>

Unsere Uhren sammeln viele Zahlen. Diese App erklärt, was sie bedeuten, und vergleicht dich zuerst nur mit dir selbst. Wer möchte, gründet mit Freunden eine kleine Gruppe. Wir bauen sie zu zweit: Justin mit Apple Watch und Leandro mit Garmin. Zusätzliche Kosten: 0&nbsp;€.

**[Roadmap](#roadmap)** · **[Module](#module)** · **[Aufgaben](tasks/todo.md)** · **[Spezifikation](SPEC.md)** · **[Entscheidungen](docs/decisions.md)**

## Das läuft schon

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/funktionen-dunkel.webp">
  <img src="docs/bilder/funktionen-hell.webp" width="100%" alt="Morgen und Abend: Morgens geht die Sonne über der Nacht auf, abends sinkt sie über dem Tag. Schlaf: Unter dem Mond hängen die Phasen der Nacht an einer Wasserlinie, je tiefer der Schlaf, desto länger die Säule. Erholung: Gut, Normal oder Niedrig, immer mit dem Grund dazu. Gewicht: ein Balken vom Start zum Ziel und eine Linie mit Prognose. Training: ein dunkler Körper, auf dem die trainierten Muskeln glühen, daneben die Pause mit 62,5 Kilo und 8 Wiederholungen. Puls und Strecken: der Puls eines Trainings als leuchtende Kurve von Blau bis Rot, daneben die Form einer Laufrunde. Fortschritt: die Kurve einer Übung über zehn Wochen. Gruppen: vier erfundene Personen mit ihren Schritten nebeneinander. Koffein: eine Kurve, die bis zur Schlafenszeit fällt. Gewohnheiten: zwölf grüne Ringe aus je sieben Stücken, in der Mitte die Serie. Tagebuch: der heutige Tag als leuchtender Tropfen, Farbe für Stimmung, Größe für Energie, Wellen für Stress. Ernährung: vier Ringe für Kalorien, Kohlenhydrate, Eiweiß und Fett. Atemübung: ruhige Minuten, die danach im Tagebuch stehen. Kommt von selbst: Die Uhr misst, das iPhone sendet beim Öffnen einer App, die App erklärt die Werte.">
</picture>

### Für jeden Tag

- **Erholung:** Schlaf, Ruhepuls und HRV ziehen je an einer Seite der Form. Verglichen wird mit deinen letzten 30 Tagen, los geht es nach 14. Liegen mehrere Werte weit außerhalb deines üblichen Bereichs, steht das dabei.
- **Morgen und Abend:** Morgens liegt die Nacht als Linie unter dem Horizont, so tief wie dein Schlaf, und darüber geht die Sonne auf. Abends zieht sie bis Mitternacht über den Tag, deine Einträge liegen auf ihrem Bogen.
- **Schlaf:** Jede Nacht zum Antippen, mit Wach, REM, Kern und Tief. Ein ganzes Jahr leuchtet als Nordlicht, jede Nacht ist ein Strahl vom Einschlafen bis zum Aufwachen. Dazu Schlafkonto, Regelmäßigkeit und deine üblichen Zeiten.
- **Gewicht:** Ein Balken zeigt den Weg vom Start zum Ziel, eine Linie den Verlauf mit Prognose. Beim Wiegen steht der letzte Wert schon da, Fotos und Umfänge sind freiwillig. Fotos verschlüsselt der Server, bevor er sie speichert.
- **Gewohnheiten:** Bis zu zwölf eigene, mit einem Ziel von 1 bis 7 Tagen pro Woche. Abhaken geht direkt auf „Heute“. Jeder Haken wird ein Stück im Ring der Woche, dazu kommen Serien und Meilensteine.
- **Training:** Fertige Pläne für Gym und Zuhause, für Muskelaufbau oder Abnehmen, mit gut 100 Übungen zum Vormachen. Eigene Pläne und Übungen gehen auch, auf Wunsch schlägt die App einen Plan nach deinem Ziel vor. Eine Uhr führt durch Sätze und Pausen. In der Pause trägst du Gewicht und Wiederholungen ein, die Werte vom letzten Mal stehen schon da. Das geht auch ohne Internet, und danach hakt sich deine Gewohnheit selbst ab.
- **Fortschritt:** Jede Übung hat ihre Kurve mit Bestwert und geschätztem Maximum. „Nächstes Mal“ nennt Gewicht, Sätze und Wiederholungen für das nächste Training.
- **Muskeln und Belastung:** Eine leuchtende Figur zeigt je Woche, welcher Muskel wie viele Sätze bekam. Daneben steht deine Trainingszeit aus zwölf Wochen neben der Erholung. Jeder Rekord bekommt am Ende des Trainings einen eigenen Moment.
- **Puls im Training:** Die Apple Watch zeichnet mit, am nächsten Morgen steht die Kurve in der App, ohne dass du etwas tust. Du ziehst mit dem Finger durch das Training und siehst, wie lange dein Puls hoch, mittel oder ruhig war. Gemessene Kalorien ersetzen dann die geschätzten.
- **Laufstrecken:** Läufe aus Apple Health kommen mit der Form ihrer Runde, je heller die Linie, desto schneller. Gespeichert wird nur die Form, nie der Ort.
- **Tagebuch:** Der heutige Tag bleibt offen, und jede Eingabe speichert sofort. Jeder Tag ist ein leuchtender Tropfen: Die Farbe zeigt die Stimmung, die Größe die Energie, die Wellen den Stress. Dazu Koffein per Tipp, auch für Energydrinks, Alkohol, Notizen und eigene Felder. Eine Kurve schätzt, wie viel Koffein bis zur Schlafenszeit übrig bleibt.
- **Atemübung:** Ruhige Minuten mit Timer, die danach im Tagebuch stehen.
- **Ernährung:** Nach Namen suchen, von Haferflocken bis Skyr: 7.140 amtliche Grundlebensmittel und rund 446.500 Produkte aus Deutschland von Open Food Facts. Vertippt macht nichts, „filadelfia“ findet Philadelphia. Menge schieben, eintragen, fertig. Energie, Eiweiß, Fett, Kohlenhydrate und Wasser füllen die Ringe des Tages und jeder Mahlzeit, auf Wunsch mit eigenen Zielen. Barcode scannen geht auch, Fehlendes legst du selbst an.
- **Rezepte:** Eigene Rezepte mit Zutaten, umgerechnet auf deine Portionen, nach Mahlzeit sortiert, mit Suche, Filtern und auf Wunsch einem Foto. Ein Tipp trägt sie bei einer Mahlzeit ein oder setzt die Zutaten auf die Einkaufsliste.
- **Freunde und Gruppen:** Bis zu vier Personen vergleichen Schritte, Schlaf, Ruhepuls, HRV, Gewicht oder Gym-Tage. Was geteilt wird, steht vor dem Beitritt fest, und austreten geht jederzeit.
- **Challenges und Teilen:** Gegeneinander in der Bestenliste oder zusammen auf den Gipfel. Trainingspläne und Rezepte gehen als Kopie an die Gruppe, dein Original bleibt, wie es ist.
- **Startseite:** Du wählst selbst, was auf „Heute“ steht und in welcher Reihenfolge.

### Im Hintergrund

- **Automatik:** Beim Öffnen einer App fragt der Kurzbefehl den Server, was fehlt, und holt bis zu sieben Tage nach. Er kennt 166 Messwerte aus Apple Health, jeder hat seinen Platz in der Datenbank. Was er liest, bestimmt der Server, deshalb brauchen neue Funktionen keinen neuen Kurzbefehl.
- **Dein Tag:** Puls und Bewegung rund um die Uhr als Ring. Mit dem Finger geht es durch jede Stunde.
- **Archiv:** Der Export aus Apple Health bringt die alten Werte in die App, auch Puls, Kalorien und die Schlafphasen früherer Nächte.
- **Deine Daten:** Alles lässt sich herunterladen oder löschen. Eigene Programme lesen mit einem Schlüssel, der nichts ändern kann. Einmal pro Woche entsteht eine verschlüsselte Sicherung.
- **Home-Bildschirm:** Die Web-App startet wie eine normale App, in Hell und Dunkel.

Alle Werte in den Bildern sind erfunden.

## Roadmap

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/roadmap-dunkel.svg">
  <img src="docs/bilder/roadmap-hell.svg" width="100%" alt="Roadmap mit zehn Stufen in drei Blöcken. Fertig: 0 Techniktest. Wird gerade gemacht: 1 Fundament, 2 Schlaf, Herz und Archiv, 3 Tagebuch und Gewohnheiten, 4 Training, 5 Ernährung, 6 Freunde und Gruppen. Kommt noch: 7 Claude als Coach, 8 Zusammenhänge und Gesundheitsakte, 9 Ausbau. Der genaue Stand steht in tasks/todo.md.">
</picture>

### Das ist fertig

Datenbank in der EU, App-Gerüst, Schlüssel für die Übertragung, Diagramme, wöchentliche Sicherung, Export und Löschen, Tagebuch und Atemübung.

### Daran arbeiten wir

- **Im Alltagstest:** Schlaf mit Phasen, Erholung, Ruhepuls und HRV, üblicher Bereich, Gewicht, Gewohnheiten, Morgenbericht und Rückblick, Training mit gespeicherten Sätzen, eigenen Plänen und Fortschritt, Belastung und Laufstrecken, Tagesprotokoll, Rezepte mit Einkaufsliste, der Verlauf von Koffein bis zur Schlafenszeit, Import alter Health-Daten und die automatische Übertragung. Alles davon ist gebaut.
- **Ganz neu:** Der Puls beim Training. Der Test auf dem iPhone fehlt noch.
- **Neuer Aufbau:** Fünf Bereiche mit Tabs, das offene Tagebuch, der neue Kalorientracker, Rezepte mit Foto, Trainingsübersicht und Läufe sind online. Der Test auf dem iPhone fehlt noch.
- **Freunde und Gruppen:** Benutzername, Profilbild, Freunde, Gruppen und der Vergleich sind online, die Abnahme fehlt noch. Dazu kommen Challenges, gegeneinander oder zusammen auf den Gipfel, und Trainingspläne und Rezepte, die man als Kopie teilt.
- **Mitteilungen:** Die tägliche Erinnerung ist gebaut. Es fehlen noch die Schlüssel auf dem Server.
- **Sieben Tage Probebetrieb:** Danach ist das Fundament abgenommen.
- **Garmin:** Verbinden, Trennen und Abrufen sind gebaut. Es fehlen die Tabelle in der Datenbank und der Vergleich mit Garmin Connect.

### Das kommt noch

| Stufe | Was dazukommt |
|---|---|
| 1&nbsp;·&nbsp;Fundament | Sieben Tage Probebetrieb, Garmin im Alltag prüfen |
| 2&nbsp;·&nbsp;Schlaf und Herz | Garmin-Extras, auffällige Werte ganz oben auf „Heute“ |
| 7&nbsp;·&nbsp;Coach | Vorerst zurückgestellt: Claude liest die eigenen Tageswerte und schreibt einen Wochenrückblick |
| 8&nbsp;·&nbsp;Zusammenhänge und Akte | Vorerst zurückgestellt: Werte vergleichen, eigene Experimente, Blutwerte, PDF für den Arzt |
| 9&nbsp;·&nbsp;Ausbau | Vorerst zurückgestellt: Jahresrückblick, Abzeichen, Widgets für das iPhone |

Bis Stufe 6 sind 58 von 61 Aufgaben gebaut. Die Stufen 3 bis 6 sind damit komplett, dort fehlt nur noch die Abnahme im Alltag. Alle [76 Aufgaben](tasks/todo.md) stehen mit Stand und offener Prüfung in der Liste.

## Module

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/module-dunkel.svg">
  <img src="docs/bilder/module-hell.svg" width="100%" alt="Zwölf Module. Justin: Heute, Schlaf, Archiv, Gewohnheiten, Training, Zusammenhänge. Leandro: Herz und Körper, Tagebuch, Ernährung, Gesundheitsakte. Beide: Gruppen, Coach. Heute, Schlaf, Herz und Körper, Archiv, Tagebuch und Gewohnheiten laufen schon.">
</picture>

## Weg der Daten

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/daten-dunkel.svg">
  <img src="docs/bilder/daten-hell.svg" width="100%" alt="Weg der Daten: Bei der Apple Watch sendet das iPhone die Werte selbst, Garmin folgt mit der Uhr. Beides landet in einer Datenbank in der EU, in der jeder nur die eigenen Daten sieht. Die Web-App zeigt sie auf iPhone und PC.">
</picture>

Andere sehen nur, was eine Gruppe vereinbart hat, der du selbst beigetreten bist. Notizen und Fotos sieht dort niemand, und eine laufende Summe nur, wer bei derselben Challenge mitmacht. Die App stellt keine Diagnosen und ersetzt keinen Arzt.

## Lokal starten

Node.js 26 wird gebraucht.

```bash
npm ci
npm run dev
```

`npm run check` führt alle Prüfungen aus. Vor dem ersten Mal braucht es die Testbrowser, der Befehl dazu steht in der [Spezifikation](SPEC.md). Nach dem Abhaken einer Aufgabe zeichnet `node docs/bilder/erzeugen.mjs` Roadmap und Module neu. Hat sich die App verändert, fotografiert `node docs/bilder/aufnahmen.mjs` sie nach `npm run build` für die Bilder oben.

## Dokumente

| Datei | Inhalt |
|---|---|
| [SPEC.md](SPEC.md) | Was wir bauen und woran „fertig“ zu erkennen ist |
| [tasks/plan.md](tasks/plan.md) | Architektur, Bedrohungsanalyse, Risiken |
| [tasks/todo.md](tasks/todo.md) | Alle 76 Aufgaben zum Abhaken |
| [contracts/](contracts/README.md) | Gemeinsames Datenformat |
| [docs/decisions.md](docs/decisions.md) | Entscheidungen mit Begründung, auch Abweichungen von Justins Vorschlag |
| [docs/offene-fragen.md](docs/offene-fragen.md) | Offene und geklärte Fragen |
| [docs/pruefprotokoll-0.6.md](docs/pruefprotokoll-0.6.md) | Vorlage für den Drei-Tage-Vergleich |
| [docs/supabase-einrichten.md](docs/supabase-einrichten.md) | Datenbank anlegen und verbinden |
| [docs/anmeldung-einrichten.md](docs/anmeldung-einrichten.md) | Konten und was bei einem verlorenen Handy zu tun ist |
| [gewicht/anleitung.md](gewicht/anleitung.md) | Gewichts-Tracker einrichten und benutzen |
| [docs/sicherung.md](docs/sicherung.md) | Daten sichern und zurückspielen |
| [docs/freischaltung.md](docs/freischaltung.md) | Startliste, Ablauf und Rückweg für das erste fremde Konto, Überwachung |
| [docs/rechtsfragen.md](docs/rechtsfragen.md) | Fragen für die rechtliche Prüfung |
| [CLAUDE.md](CLAUDE.md) | Regeln für die Arbeit mit Claude |

> [!IMPORTANT]
> **Dieses Repo ist öffentlich.** Echte Gesundheitsdaten, Exporte, Fotos, Schlüssel und persönliche Angaben gehören nie hinein. Die App selbst bleibt nur für uns beide.
