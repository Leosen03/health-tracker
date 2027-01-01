# Rechtsfragen vor dem ersten fremden Konto (Aufgabe 6.17)

Für jemanden vom Fach. Hier stehen nur Tatsachen und Fragen, keine Antworten. Bedingungen der Anbieter gelesen am 28.12.2026.

## Worum es geht

Zwei Privatpersonen in Deutschland betreiben eine Web-App für sich und Freunde: höchstens 20 Konten, nur mit Einladungscode, ab 16 Jahren, kostenlos, ohne Werbung und ohne Auswertung der Nutzung. Gespeichert werden Gesundheitsdaten, zum Beispiel Schlaf, Puls, Gewicht, Stimmung, Notizen und Fotos. Die beiden Betreiber könnten technisch alles lesen.

Vor der ersten Nutzung willigt jede Person ausdrücklich ein, gespeichert werden Zeitpunkt und Fassung des Textes. Jede kann alles herunterladen und ihr Konto samt Daten löschen. Verschlüsselte Sicherungen auf einem privaten PC verschwinden nach spätestens 30 Tagen. Texte: `/datenschutz` und `/einwilligung` in der App, beide sind Entwürfe.

| Dienst | Aufgabe | Tarif | Vertrag |
|---|---|---|---|
| Supabase | Datenbank und Anmeldung, Frankfurt | kostenlos | Ein Vertrag zur Auftragsverarbeitung ist Teil der [Bedingungen](https://supabase.com/terms). Einen Ausschluss des Gratis-Tarifs haben wir nicht gefunden. Für besondere Daten verlangt er ausdrückliche Einwilligungen ([DPA](https://supabase.com/legal/dpa)) |
| Vercel | Server der App, Frankfurt. Alle Werte laufen hier durch | Hobby, kostenlos | Die [Bedingungen](https://vercel.com/legal/terms) verweisen auf einen [Vertrag](https://vercel.com/legal/dpa), der laut eigenem Text nur für Pro und Enterprise gilt und besondere Daten in „Customer Data“ verbietet (Anhang 1, Nr. 6). Hobby erlaubt nur private oder nicht kommerzielle Nutzung. Inhalte darf Vercel dort für KI-Training nutzen und an Dritte weitergeben, bis man widerspricht (Abschnitt 3). Laut [Ankündigung](https://vercel.com/changelog/updates-to-terms-of-service-march-2026) geht es um Code, Fehler und Nutzungsstatistik ohne persönliche Angaben |
| Open Food Facts | Suche nach Lebensmitteln über unseren Server | kostenlos | keiner, übertragen wird nur Suchwort oder Barcode |
| Apple, Google, Microsoft, Mozilla | wecken das Gerät für eine Erinnerung, ohne Inhalt | kostenlos | keiner |

## Fragen

1. **Vercel.** Dürfen Gesundheitsdaten von Freunden über Vercel laufen, wenn der Vertrag den Tarif nicht nennt und solche Daten ausschließt? Ein Bezahltarif ändert nach unserem Verständnis nur das Erste. Muss die App für fremde Konten zu einem anderen Anbieter?
2. **DSGVO.** Gilt sie hier, oder greift die Ausnahme für persönliche und familiäre Tätigkeiten (Art. 2 Abs. 2 lit. c)? Macht es einen Unterschied, ob es 3 oder 20 Konten sind?
3. **Wenn sie gilt:** Reichen Einwilligung und Datenschutzseite? Braucht es eine Datenschutz-Folgenabschätzung (Art. 35), ein Verzeichnis der Verarbeitungen (Art. 30) und eine Vereinbarung zwischen den beiden Betreibern (Art. 26)?
4. **Kontakt.** Auf `/datenschutz` stehen nur Vornamen, keine Adresse. Reicht das unter Freunden?
5. **Impressum.** Wir halten es für unnötig, weil die App nur privaten Zwecken dient. Die Adresse ist aber öffentlich erreichbar. Stimmt das?
6. **Nachweis der Einwilligung.** Nach dem Löschen des Kontos verschwindet er mit. Müssen wir ihn aufbewahren (Art. 7 Abs. 1), und wenn ja, was genau und wie lange?
7. **Übermittlung in die USA.** Beide Firmen sitzen außerhalb der EU, gerechnet und gespeichert wird in Frankfurt. Reicht der Hinweis auf `/datenschutz`?
8. **Alter.** Es wird nur per Häkchen bestätigt. Reicht das?
9. **Open Food Facts.** Die Lizenz ODbL verlangt etwas, wenn man eine abgeleitete Datenbank öffentlich nutzt. Nutzer speichern einzelne Produkte als Kopie in ihrem Protokoll. Ändert sich mit bis zu 20 Personen etwas?
10. **Medizinprodukt.** „Heute“ weist darauf hin, wenn Schlaf, Ruhepuls oder HRV weit vom eigenen Schnitt der letzten 30 Tage abweichen, mit dem Zusatz „kein Alarm und keine Diagnose“. Feste Grenzen gibt es nicht. Macht das die App zum Medizinprodukt (Verordnung (EU) 2017/745), und gilt die Verordnung für eine private, kostenlose App überhaupt? Was wir dazu gefunden haben, steht in `tasks/plan-2.9.md`.

## Antworten

Noch keine. Hierher kommt nur das Ergebnis mit Datum, kein Schriftwechsel und keine Namen, denn das Repo ist öffentlich.
