# Plan 2.9: Auffälligkeiten auf „Heute“

**Status, 01.01.2027:** Von Leandro freigegeben und gebaut. Justin prüft im Pull Request.

## Rechtsfrage: Wird die App damit zum Medizinprodukt?

Keine Rechtsberatung, sondern was in den Quellen steht.

- Es zählt, wofür der Hersteller die App bestimmt, auch durch ihre Texte (EU-Verordnung 2017/745, Art. 2 Nr. 12). Ein Satz wie „kein Medizinprodukt“ hilft laut BfArM nicht, wenn der Rest anders klingt.
- **Nicht betroffen:** Wellness- und Fitness-Apps ([MDCG 2019-11 rev.1](https://health.ec.europa.eu/document/download/b45335c5-1679-4c71-a91c-fc7a4d37f12b_en), der Leitfaden der EU zu Software).
- **Betroffen:** eine Uhren-App, die unregelmäßigen Herzschlag meldet, um Rhythmusstörungen zu erkennen (derselbe Leitfaden). Der Puls zählt dort zu den lebenswichtigen Werten, und Software zum Überwachen von Körperfunktionen ist mindestens Klasse IIa.
- **Offen:** ob eine private, kostenlose App überhaupt darunterfällt. „Auf dem Markt bereitstellen“ setzt eine Geschäftstätigkeit voraus, „in Betrieb nehmen“ nicht ausdrücklich. Das steht als Frage 10 in `docs/rechtsfragen.md`.

**Folge:** Der Vergleich mit dem eigenen Schnitt bleibt nah an einer Fitness-App. Feste Pulsgrenzen, Hinweise auf schnelle Schwankungen und Wörter wie „überwachen“ oder „erkennen“ rücken sie in Richtung Medizinprodukt.

## Was wir bauen

Bisher erschien ein Hinweis erst bei zwei ungewöhnlichen Werten (2.5). Neu reicht **ein** Wert, wenn er sehr weit weg liegt.

| | Zwei Werte zusammen (wie bisher) | Ein Wert allein (neu) |
|---|---|---|
| Abstand vom eigenen Schnitt | 2 Standardabweichungen | 3 Standardabweichungen |
| Mindestens: Schlaf, Ruhepuls, HRV | 45 Min., 3 Schläge, 9 ms | 60 Min., 4 Schläge, 12 ms |

- **Warum 3:** Bei zufälliger Schwankung schlüge ein einzelner von drei Werten mit 2 Standardabweichungen etwa 50-mal im Jahr an, mit 3 etwa dreimal. Echte Werte schwanken unruhiger, es werden eher mehr. Eine Faustregel, keine medizinische Grenze.
- **Unverändert:** 14 Vergleichstage, keine Hinweise zu Werten, die älter als gestern sind, abschaltbar und verschiebbar unter „Anpassen“.
- **Text:** Wert, Tag und eigener Bereich wie bisher. Dazu: „Das ist kein Alarm und keine Diagnose. Steht hier nichts, heißt das nicht, dass alles in Ordnung ist.“
- **Aufwand:** keine neue Tabelle, keine neuen Abfragen. Geändert werden `heute/rechnen.ts`, `heute/texte.ts` und `heute/hinweis.tsx`, dazu `docs/decisions.md` und `docs/rechtsfragen.md`.

## Was wir weglassen

- **Hoher Puls in Ruhe als feste Grenze und schnelle Schwankungen:** rechtlich heikel. Außerdem kommen die Werte zu spät an. Die Uhr kann es besser: Garmin und Apple melden hohen Puls in Ruhe selbst und sofort, bei Garmin nach zehn Minuten Ruhe ([Anleitung](https://www8.garmin.com/manuals/webhelp/GUID-91BDFC0A-876D-451A-AF8E-8DD63A4D6B85/EN-US/GUID-F00E423A-165E-4557-91EE-DC2EDF737E79.html)).
- **Puls in der Nacht:** Stundenwerte gibt es nur von der Apple Watch und erst am nächsten Tag.

## Tests

- Ein Wert knapp unter und genau auf der neuen Grenze, nach oben und unten, für Schlaf, Ruhepuls und HRV.
- Ein sehr ungewöhnlicher und ein leicht ungewöhnlicher Wert: Es gilt die Regel für zwei.
- 13 und 14 Vergleichstage, fehlende Werte, Werte von vorgestern, gar keine Daten.
- Starke eigene Schwankung: Die Grenze wächst mit.
- Im Browser: Hinweis mit einem Wert, Text vollständig, 320 Pixel, große Schrift. Das andere Konto sieht nichts davon.

## Für die Prüfung

- **Justin:** `heute` ist Justins Ordner, und 2.5 sagte bisher ausdrücklich, dass ein einzelner Wert keinen Hinweis auslöst. Die Tests dazu in `heute/rechnen.test.ts` und `tests/e2e/heute.spec.ts` haben sich deshalb mit der Regel geändert. Die Grenzen für zwei Werte sind unverändert.
- Der Hinweis braucht nicht mehr zwei vorhandene Werte am Tag. Liefert die Uhr erst einen, kann schon der auffallen.
- Bei Leandro kann frühestens Mitte Januar 2027 etwas erscheinen, vorher fehlen die 14 Vergleichstage.
