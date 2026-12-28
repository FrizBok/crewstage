# Phase 2: Lager – Detailplan

**Ziel:** Der gesamte Bestand ist erfasst, trägt Etiketten und lässt sich mit dem Handy scannen.

**Grundlage:** freigegebener Plan, dazu die [Regeln für alle Phasen](phase-1-fundament.md#regeln-für-alle-phasen).

**Nicht in dieser Phase:** Buchungen und freie Stückzahl pro Tag (Phase 3), Prüffristen (Phase 4), Defekt melden und Reparaturen (Phase 5). Der Zustand „unterwegs“ kommt mit der Ausgabe in Phase 3.

## Begriffe und Tabellen

| In der Oberfläche | Tabelle           | Inhalt                                                                                             |
| ----------------- | ----------------- | -------------------------------------------------------------------------------------------------- |
| Material          | `articles`        | Bezeichnung, Gewerk, Art (Einzelgeräte oder Menge), Lagerort, Mietpreis, Mindestbestand            |
| Gerät             | `devices`         | Ein einzelnes Stück: Geräte-ID, Inventarnummer, Seriennummer, Zustand, Kaufdatum, Anschaffungswert |
| Case              | `cases`           | Behälter mit festem Inhalt, auch für Sets und Zubehör                                              |
| Menge im Case     | `case_items`      | Stückzahl eines Mengenartikels in einem Case. Geräte verweisen selbst auf ihr Case                 |
| Lagerort          | `locations`       | Halle, Regal, Fach; ein Ort kann in einem anderen liegen                                           |
| Gewerk            | `categories`      | Ton, Licht, Video, Bühne, Strom als Start, je Firma änderbar                                       |
| Etiketten-Vorlage | `label_templates` | Größe, Drucker und Bausteine eines Etiketts, eine ist Standard, eine für Kabel                     |
| Etikettengröße    | `label_sizes`     | Eigene Größe zum Auswählen in den Vorlagen                                                         |
| Mietstaffel       | `price_scales`    | Eine Zeile je Firma: Faktor je Zahl der Miettage, dazu der Faktor für jeden weiteren Tag           |

## Regeln

1. **Art steht fest.** Ob Material einzeln oder als Menge geführt wird, lässt sich nach dem Anlegen nicht mehr ändern.
2. **Bestand** ist bei Mengen die gezählte Zahl, bei Einzelgeräten die Zahl der Geräte, die nicht ausgemustert sind. Er wird bei Geräten nie gespeichert.
3. **Bestand ändern** geht über Zugang, Entnahme oder Zählung. Zugang und Entnahme rechnen in der Datenbank, damit zwei gleichzeitige Eingaben sich nicht überschreiben.
4. **Case.** Ein Gerät steckt in höchstens einem Case und liegt dann dort, wo das Case liegt. In allen Cases zusammen steckt nie mehr, als da ist.
5. **Lagerort eines Geräts** ist der des Case, sonst sein eigener, sonst der des Materials.
6. **Ausmustern statt löschen.** Löschen ist für Fehleingaben da. Ein ausgemustertes Gerät verlässt sein Case.
7. **Mietpreis** gilt pro Tag. Bei normaler Besteuerung ist er netto, und am Auftrag kommen 19 % Umsatzsteuer dazu. Bei Kleinunternehmern ist er der Endpreis. Die Firma wählt das in ihren Einstellungen; beim Umstellen bleiben eingetragene Beträge gleich. Anschaffungswerte sind immer netto, Kosten im Fuhrpark immer brutto. Über mehrere Tage gilt je Material entweder Tagespreis mal Tage („Jeder Tag voll“) oder die Staffel der Firma.
8. **QR-Code** enthält `<Adresse>/e/<Kennung>`. So öffnet auch die normale Handykamera das richtige Teil. Beim Scannen in CrewStage zählt nur die Kennung, alte Etiketten überstehen also einen Umzug auf eine andere Adresse. Geräte, Cases und Mengenartikel (für das Regal) haben je eine Kennung.
9. **Geräte-ID** ist freiwillig und folgt in der Vorgabe dem Muster Firma, Gewerk, laufende Nummer: `ABC-TON-0001`. Den Aufbau legt jede Firma mit `%Kürzelfirma%`, `%Gewerkkürzel%` und `%Gerätenummer%` selbst fest (`tag-pattern.ts`). Die Nummer steht immer am Ende, damit CrewStage weiterzählen und nach getippten Zahlen suchen kann. Ein neuer Aufbau gilt nur für neue IDs. Beim Anlegen steht die nächste freie ID des gewählten Gewerks schon im Feld; unverändert wird sie erst beim Speichern vergeben, damit zwei Leute nicht dieselbe bekommen. Vorhandene IDs lassen sich übernehmen, auch mit anderem Aufbau. Haben Firma und Gewerk ein Kürzel, vergibt CrewStage sie beim Anlegen selbst und zählt dabei je Gewerk von der höchsten weiter. Wie viele Stellen die Nummer hat, steht am Gewerk (3 bis 6, Vorgabe 4). Viele gleiche Geräte lassen sich auch ab einer ersten ID anlegen. Ohne ID gilt die Inventarnummer.
10. **Etiketten-Vorlage.** Die Bausteine liegen in vier Bereichen (oben, links, rechts, unten) statt frei verschiebbar, damit ein langer Name nichts überdeckt. Text wird erst kleiner und dann gekürzt; was gar nicht passt, fehlt mit einer Meldung. Solange eine Firma nichts gespeichert hat, gelten die mitgelieferten Vorlagen aus `label-model.ts`. Beim Speichern gehen nur die geänderten Vorlagen an den Server, damit sich zwei Leute nicht gegenseitig überschreiben. Im QR-Code steht die Adresse in Großbuchstaben, dadurch kommt er bei einer kurzen Domain mit 25 statt 29 Feldern aus und passt lesbar auf 30 × 15 mm. Die ältere Schreibweise gilt weiter. Kabeletiketten tragen keinen QR-Code, dafür groß die Länge. Sie kommt aus dem Ende der Bezeichnung (`splitLength`), ein eigenes Feld gibt es nicht. Als Kabel gilt, was beim Verleih nur gezählt wird oder in einem Gewerk mit „Kabel“ im Namen liegt; dafür ist beim Drucken der Standard für Kabel gewählt. Geräte und Kabel druckt man nacheinander, weil dazwischen die Rolle wechselt. Die mitgelieferten Vorlagen haben 300 dpi, und das PNG nennt seine Auflösung (`png.ts`), damit die App des Druckers die Größe kennt.

## Rechte

| Recht             | Wer         | Wofür                                    |
| ----------------- | ----------- | ---------------------------------------- |
| `stock:read`      | alle        | Lager ansehen, suchen, scannen           |
| `stock:manage`    | Chef, Lager | Material, Geräte, Cases, Orte, Etiketten |
| `prices:manage`   | Chef, Büro  | Mietpreise und Staffel sehen und ändern  |
| `purchase:manage` | Chef        | Anschaffungswerte sehen und ändern       |

Preise und Werte entfernt schon der Dienst auf dem Server, nicht erst die Oberfläche.

## Schritte

### A Datenbank und Fachlogik (`src/server/stock`)

- [x] Tabellen, Firmentrennung, Rechte, Gewerke für neue und bestehende Firmen
- [x] `amounts.ts`: Geld und ganze Zahlen aus deutscher Eingabe; `pricing.ts`: Mietpreis für n Tage
- [x] `places.ts` (Lagerorte, Gewerke), `articles.ts`, `devices.ts`, `cases.ts`, `scale.ts`, `labels.ts`
- [x] Fotos über die Dateiablage aus Phase 1
- **Prüfung:** jede Regel oben hat einen Test gegen echtes PostgreSQL, dazu Firmentrennung und fehlende Preise je Rolle

### B Oberfläche

- [x] Menü: Lager; am Handy „Scannen“ in der Mitte, ab sechs Punkten „Mehr“
- [x] Übersicht mit Suche beim Tippen, Filter nach Gewerk, Hinweis bei zu wenig Bestand
- [x] Schnellerfassung: Foto, viele gleiche Geräte in einem Schritt, Gewerk und Lagerort bleiben für das nächste Teil stehen
- [x] Seiten für Material, Gerät und Case mit Verlauf; Lagerorte, Gewerke, Mietstaffel

### C Etiketten und Scan

- [x] Etiketten nach eigenen Vorlagen für Etikettendrucker mit 203 oder 300 dpi. CrewStage zeichnet sie Punkt für Punkt in der Auflösung des Druckers (`lager/etiketten/picture.ts`), damit jedes Feld des QR-Codes auf ganzen Druckpunkten sitzt. Dasselbe Bild gibt es als PNG für die App des Druckers
- [x] A4-Bogen (70 × 37 mm, 24 Stück) mit festem Aufbau, auch ab einer bestimmten Stelle auf dem Bogen
- [x] Editor für die Vorlagen (`lager/etiketten/vorlagen`): Bausteine hinzufügen, entfernen und umsortieren, eigene Etikettengrößen, mehrere Vorlagen mit einem Standard
- [x] Scannen mit der Kamera, mit einem Handscanner am PC oder durch Eintippen der Nummer
- [x] Cases per Scan packen
- **Prüfung:** gedrucktes PDF hat die richtigen Maße, der QR-Code darauf ist lesbar und führt zum Gerät

## Worauf bei der Prüfung besonders zu achten ist

- Doppelt abgeschicktes Formular bei schlechtem Empfang legt Material nicht zweimal an.
- Zwei Leute ändern gleichzeitig denselben Bestand oder packen dasselbe Gerät ein.
- Preis als „1.290,00“, „75“ oder „75.50“ eingegeben; Unsinn wird abgelehnt statt geraten.
- Ein großes Handyfoto lädt schnell und liegt richtig herum.
- Etikett einer fremden Firma oder ein ganz anderer QR-Code vor der Kamera: klare Meldung, kein Fehler.
- Kamera verboten oder ohne HTTPS: Eintippen geht trotzdem.
