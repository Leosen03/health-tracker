# Änderung der Spezifikation: Freunde und Gruppen

**Status:** Von Leandro freigegeben am 27.12.2026. Justins Freigabe steht aus.
**Grundlage:** [SPEC.md](SPEC.md). Was hier nicht steht, gilt dort weiter. Nach dem Umbau übernehmen wir das Ergebnis in `SPEC.md`.

## Ziel

Jeder nutzt den Health Tracker zuerst für sich allein. Wer möchte, fügt Freunde hinzu und vergleicht sich mit ihnen in kleinen Gruppen.

**Nutzer:** Leandro, Justin und Freunde, die einen Einladungscode bekommen. Anfangs höchstens 20 Konten. *(Ergänzung, 28.12.2026)* Die App bleibt privat: kostenlos, ohne Werbung, ohne offene Registrierung. Ohne Konto zeigt sie nie Werte, nur Anmeldung, Registrierung und leere Modulseiten. Suchmaschinen sind ausgesperrt.

## Heute

- Die App ist für genau zwei Konten gebaut, neue Registrierungen sind gesperrt.
- Eine Freigabe gilt für jedes andere Konto. Ab dem dritten Konto sähe auch ein Fremder die Werte.
- „Wir“ zeigt den Vergleich zwischen zwei namenlosen Personen.

## Bausteine

| Nr. | Baustein | Inhalt | Braucht |
|---|---|---|---|
| 1 | `profil` | Benutzername und Profilbild | – |
| 2 | `freunde` | Suchen, anfragen, annehmen, entfernen | 1 |
| 3 | `gruppen` | Erstellen, einladen, beitreten, austreten | 2 |
| 4 | `vergleich` | Werte der Gruppe nebeneinander, auch Gewicht und Gym | 3 |
| 5 | `zugang` | Einladungscode, Einwilligung, Konto löschen | 1 |

Gebaut wird in dieser Reihenfolge. Die Bausteine 1 bis 4 nutzen zuerst nur die beiden vorhandenen Konten.

## Neues Verhalten

### 1. Profil

- Jeder wählt einen Benutzernamen: 3 bis 20 Zeichen, Kleinbuchstaben, Ziffern und Unterstrich, einmalig in der App. Er lässt sich ändern.
- Wer noch keinen hat, wird unter „Wir“ danach gefragt. Alles andere geht auch ohne.
- Das Profilbild ist freiwillig. Es wird quadratisch zugeschnitten und verkleinert, Angaben wie der Aufnahmeort fallen dabei weg. Der Server verschlüsselt es vor dem Speichern.
- Das Bild sehen Freunde, Mitglieder gemeinsamer Gruppen und Personen mit offener Anfrage oder Einladung. Ohne Bild erscheinen die Anfangsbuchstaben.
- Die E-Mail-Adresse sieht niemand sonst in der App.

### 2. Freunde

- Beim Tippen schlägt die Suche ab drei Zeichen bis zu fünf Benutzernamen vor, die so beginnen. Sie zeigt nur Namen, keine Bilder und keine Werte.
- Jeder mit Benutzernamen ist damit für alle anderen Nutzer auffindbar. Das steht bei der Wahl des Namens dabei.
- Eine Freundschaft entsteht erst, wenn die andere Person die Anfrage annimmt. Anfragen lassen sich ablehnen und zurückziehen.
- Freundschaft allein zeigt keine Gesundheitswerte.
- Wer einen Freund entfernt, bleibt mit ihm in gemeinsamen Gruppen. Darauf weist die App beim Entfernen hin.

### 3. Gruppen

- Eine Gruppe hat höchstens vier Mitglieder, offene Einladungen zählen mit. Verglichen wird ab zwei. Jeder kann in mehreren Gruppen sein.
- **Beim Erstellen** legt man Name und Messwerte fest. Vorausgewählt ist nichts, mindestens ein Messwert ist nötig.
- **Vor dem Beitritt** zeigt die Einladung alle Mitglieder und jeden Messwert, den die Gruppe teilt. **Wer annimmt, teilt genau diese Werte.** Wer erstellt, teilt sie ebenso.
- Einzelne Messwerte lassen sich danach nicht abschalten und die Liste nicht ändern. Für andere Messwerte erstellt man eine neue Gruppe.
- Jedes Mitglied kann eigene Freunde einladen. **Auch spätere Mitglieder sehen die Werte**, das steht in der Einladung und beim Erstellen.
- Jeder kann jederzeit austreten. Ab diesem Moment sieht die Gruppe nichts mehr von ihm und er nichts mehr von der Gruppe.
- Wer die Gruppe erstellt hat, kann sie umbenennen und Mitglieder entfernen. Tritt diese Person aus, übernimmt das Mitglied, das am längsten dabei ist. Nach dem letzten Austritt verschwindet die Gruppe.

### 4. Vergleich

| Messwert | Was die Gruppe sieht |
|---|---|
| Schritte, Schlafdauer, Ruhepuls, HRV | Eigener Schnitt der letzten 30 Tage und die Zahl der Tage mit Wert |
| Gewicht | Nur die neueste Zahl aus dem Gewicht-Tracker mit Datum |
| Gym | Tage mit gespeichertem Gym-Training: diese Woche und im Schnitt der letzten vier vollen Wochen |

- Die Datenbank gibt nur diese Ergebnisse heraus. Tageswerte, Verlauf, Notizen, Fotos, Maße, Übungen und Trainingsgewichte verlassen das eigene Konto nicht.
- Bei Schritten und Gym steht der höchste Wert oben. Alle anderen Messwerte haben keine Rangliste, niemand gilt als besser oder schlechter.
- Pläne für „Zuhause“ zählen nicht als Gym. Zwei Trainings an einem Tag zählen einmal.
- Wer keine Werte hat, erscheint mit „keine Angabe“ und nie mit 0. Beim Gym gilt 0 nur, wenn früher schon ein Gym-Training gespeichert wurde.
- HRV von Apple und Garmin bleiben zwei getrennte Messwerte.
- **Ausnahme Challenges (6.4, Nachtrag von Justin am 30.12.2026, Leandro prüft ihn im Pull Request):** Wer freiwillig mitmacht, zeigt den anderen Teilnehmenden die eigene Summe seit dem Start für diesen einen Messwert. Daraus lässt sich ablesen, wie viel an einem Tag dazukam. Das steht vor dem Mitmachen auf dem Bildschirm. Gezählt werden nur Schritte, Gym und, ohne Rangliste, Schlafdauer. Mit dem Aussteigen oder Austreten ist die Summe wieder weg.
- **Neu gegenüber heute:** Jeder hat seinen eigenen Schnitt. Bisher zählten nur gemeinsame Tage, bei vier Personen blieben davon oft kaum welche.

### 5. Zugang

- *(Geändert, 28.12.2026)* Nur Leandro und Justin können Einladungscodes erstellen, bisher war es jeder Nutzer. Alle anderen sehen das Einladen nicht. Ein Code gilt einmal und sieben Tage.
- Bei Supabase bleiben Registrierungen gesperrt. Nur unser Server legt Konten an, und nur mit gültigem Code.
- Vor der ersten Nutzung bestätigt jeder das Mindestalter von 16 Jahren und willigt ausdrücklich in die Verarbeitung der Gesundheitsdaten ein. Gespeichert werden Zeitpunkt und Fassung des Textes. Das gilt auch für die beiden vorhandenen Konten.
- Jeder kann sein Konto selbst vollständig löschen. Aus den Sicherungen verschwinden die Daten spätestens nach 30 Tagen.
- Ein vergessenes Passwort setzen Leandro oder Justin von Hand zurück. Grund: Supabase verschickt ohne eigenen Maildienst nur Mails an Teammitglieder ([Supabase, gelesen am 27.12.2026](https://supabase.com/docs/guides/auth/auth-smtp)).

### Navigation

- „Wir“ bleibt in der Leiste. Ohne Freunde und Gruppen steht dort die Freundesuche, danach stehen dort die Gruppen und „Gruppe erstellen“.
- Neben dem Konto kommt ein Symbol für Freunde dazu. Ein Punkt zeigt offene Anfragen und Einladungen, auch für Screenreader.
- Die Seite „Freigaben“ im Konto entfällt. Das Konto bekommt einen Abschnitt für Benutzername und Bild.
- Texte wie „für zwei“ und „andere Person“ verschwinden aus der App.

### Umstieg

- Bisherige Freigaben enden und werden nicht übernommen. Eigene Gesundheitswerte bleiben unverändert.
- „Herunterladen“ und „Löschen“ umfassen auch Profil, Freundschaften, Gruppen und Einwilligung.
- Freundschaften und Gruppen stehen nicht in der Sicherung. Sonst machte das Zurückspielen einen Austritt rückgängig.

## Datenschutz

- **Kein fremdes Konto**, bevor Baustein 5, Datenschutzseite und Angriffstest fertig sind. Fremd heißt: jedes Konto außer denen von Leandro und Justin, auch das eines Freundes.
- Leandro und Justin könnten als Verwalter technisch alles lesen. Das steht auf der Datenschutzseite und vor der Einwilligung.
- *(Ergänzung, 28.12.2026)* `/datenschutz` ist eine kurze, verständliche Seite: was gespeichert wird, bei welchen Diensten, wer es lesen kann, wie man es herunterlädt und löscht.
- *(Ergänzung, 28.12.2026)* Ein Impressum gibt es nicht, weil die App nur privaten Zwecken im Freundeskreis dient. Das ist unsere Einschätzung, nicht rechtlich geprüft. Mit Geld, Werbung oder offener Registrierung gilt sie nicht mehr.
- Die Ausnahme für rein private Nutzung (Art. 2 Abs. 2 lit. c DSGVO) greift mit fremden Nutzern wahrscheinlich nicht mehr. Auch im Freundeskreis ist das unklar, denn wir speichern Gesundheitsdaten anderer. Einwilligung, Herunterladen und Löschen bleiben deshalb.

## Fertig, wenn

1. Zwei Personen befreunden sich, gründen eine Gruppe und sehen ihre Werte nebeneinander, auf iPhone und PC.
2. Eine fünfte Person kommt nicht in eine Gruppe, auch nicht, wenn zwei gleichzeitig annehmen.
3. Mit einem fremden Konto lässt sich kein Wert abrufen, weder als Freund ohne Gruppe noch als Eingeladener vor dem Annehmen noch nach dem Austritt.
4. In einer Gruppe ohne Gewicht gibt die Datenbank kein Gewicht heraus, auch nicht direkt an der App vorbei.
5. Mit Gewicht erscheinen nur Zahl und Datum.
6. Ein Code funktioniert genau einmal und nach sieben Tagen nicht mehr. Erstellen können ihn nur Leandro und Justin, auch direkt an der App vorbei.
7. Nach dem Löschen eines Kontos ist in der Datenbank nichts mehr von dieser Person zu finden.
8. Wer keine Freunde hat, kann alles Übrige wie bisher benutzen.
9. `npm run check` ist grün, kein vorhandener Test wurde abgeschwächt.

## Grenzen

- **Immer:** Rechte in der Datenbank prüfen, nicht nur in der Oberfläche. Sicherung vor jeder Tabellenänderung.
- **Vorher absprechen:** Ausführen der Datenbankdateien, Zusammenführen, Veröffentlichen. Änderungen in Justins Ordnern `ui`, `gewicht` und `training` prüft Justin.
- **Nie:** Rangliste für Gewicht, fremde Einzelwerte, Freigabe ohne bestandenen Angriffstest.

## Später

- **Offene Registrierung:** braucht einen Maildienst, Schutz vor Missbrauch und eine neue rechtliche Bewertung samt Impressum.
- **Personen blockieren:** wird mit der offenen Registrierung nötig.
- **Mitteilungen für Anfragen:** vorerst reicht der Punkt am Symbol.
- **Gewichte und Bestleistungen im Gym vergleichen:** erst einmal nur die Besuche.
- **Garmin für andere Nutzer:** der geplante Zugang ist nur für die eigenen Daten gedacht ([Garmin, gelesen am 27.12.2026](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)). Andere tragen von Hand ein oder nutzen Apple Health.
- **Challenges, geteilte Pläne und Rezepte:** gebaut in 6.4 und 6.5, beides in Gruppen. Geteilt wird eine Kopie. Wer sie übernimmt, behält sie auch nach dem Zurückziehen.

## Offen

| Punkt | Nötig bis |
|---|---|
| Justins Zustimmung zu dieser Änderung | vor dem Zusammenführen |
| Rechtliche Prüfung durch jemanden vom Fach: Gilt die DSGVO für diesen privaten Freundeskreis? Wenn ja, reichen Einwilligung und Datenschutzseite, und was fehlt noch, etwa Verträge mit Supabase und Vercel oder eine Datenschutz-Folgenabschätzung? Stimmt es, dass kein Impressum nötig ist? | vor dem ersten fremden Konto |
| Erlauben die kostenlosen Tarife diese Nutzung? *(Nachgelesen, 28.12.2026)* Bei Supabase steht nichts dagegen. Bei Vercel ist private Nutzung erlaubt, aber der Vertrag zum Datenschutz gilt nur für Bezahltarife und schließt Gesundheitsdaten aus. Fragen für die rechtliche Prüfung: [docs/rechtsfragen.md](docs/rechtsfragen.md) | vor dem ersten fremden Konto |
| Darf Leandro Garmin-Werte in einer Gruppe zeigen? *(Geklärt, 30.12.2026)* Ja, so entschieden von Leandro nach Garmins Bedingungen | erledigt |
| Speicher: Der Gratis-Tarif hat 500 MB. Ein Foto im Gewicht-Tracker darf bis zu 3 MB belegen, wenige Konten könnten ihn füllen. *(Gelöst, 28.12.2026)* Höchstens 20 MB Fotos je Konto, die Gesamtgröße sieht Leandro monatlich nach | erledigt in 6.16 |
| Die Bremse gegen Raten zählt alle Eingaben je Internetanschluss. Reicht sie für mehrere Nutzer im selben WLAN? | vor dem ersten fremden Konto |
