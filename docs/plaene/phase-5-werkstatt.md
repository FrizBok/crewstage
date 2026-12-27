# Phase 5: Werkstatt – Detailplan

**Ziel:** Jeder Defekt hat einen Auftrag und eine Historie, und nichts Kaputtes geht aus Versehen wieder raus.

**Grundlage:** freigegebener Plan, dazu die [Regeln für alle Phasen](phase-1-fundament.md#regeln-für-alle-phasen).

**Nicht in dieser Phase:** Stundenzettel und Freigabe von Stunden (Phase 6), Schäden auf Lieferschein oder Angebot (Phase 7), Auswertungen über alle Kosten (Phase 8). Ein Ersatzteillager gibt es nicht, Ersatzteile stehen als Text mit Preis am Auftrag.

## Begriffe und Tabellen

| In der Oberfläche               | Tabelle          | Inhalt                                                                                                                                                    |
| ------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Werkstattauftrag                | `repairs`        | Nummer, ein Gerät, ein Fahrzeug oder eine Stückzahl eines Materials, was kaputt ist, Foto, Stand, einsatzfähig ja oder nein, eigene oder fremde Werkstatt |
| Arbeitszeit, Ersatzteil, Kosten | `repair_entries` | Ein Eintrag je Arbeit oder Beleg: Tag, Dauer oder Betrag, wer, Beleg als Datei                                                                            |

## Regeln

1. **Ablauf:** gemeldet, in Arbeit, wartet auf Teile, erledigt, freigegeben. Zwischen den ersten vier geht es in jede Richtung, freigeben geht jederzeit. Freigegebenes lässt sich wieder öffnen.
2. **Gesperrt** ist nur, was ein offener Auftrag als nicht einsatzfähig kennzeichnet, von der Meldung bis zur Freigabe. Gibt es mehrere, zählt der letzte. Ein gesperrtes Gerät oder Fahrzeug gilt als defekt; von Hand lässt sich dieser Zustand nicht mehr setzen.
3. **Mengen:** Der Auftrag gilt für eine Stückzahl. Sie zählt weiter zum Bestand, aber nicht als frei. Das wird berechnet und nicht gespeichert.
4. **Nicht zu retten:** Ausmustern schließt den Auftrag. Gerät oder Fahrzeug ist dann ausgemustert, eine Menge wird vom Bestand abgezogen. Wer etwas auf seiner eigenen Seite ausmustert oder als verloren ausbucht, schließt damit auch seine offenen Aufträge.
5. **Fällige Prüfungen und Wartungen** erscheinen von selbst in der Werkstatt, sobald ihr Vorlauf beginnt. Sie lassen sich dort abhaken oder, wenn Arbeit und Kosten anfallen, als Auftrag anlegen.
6. **Nicht bestanden** legt für jedes durchgefallene Gerät oder Fahrzeug einen Auftrag an. Bei einer Menge fragt CrewStage danach, wie viele Stück betroffen sind.
7. **Schäden bleiben am Auftrag:** Was bei der Rücknahme oder von einem Auftrag aus gemeldet wird, steht auch dort.
8. **Kosten eines Fahrzeugs** enthalten seine Werkstattaufträge. Wer dort einträgt, trägt im Fuhrpark nichts doppelt ein.
9. **Nachweise bleiben.** Was einen Werkstattauftrag hat, wird ausgemustert statt gelöscht. Ein versehentlicher Auftrag lässt sich löschen, solange nichts eingetragen ist.
10. **Schon defekt:** Was beim Einspielen dieser Phase als defekt markiert ist, bekommt einen offenen Werkstattauftrag.
11. **Überfällige Prüfungen warnen nur.** Beim Laden kommt wie bisher eine Rückfrage. Der Plan sah dafür eine Sperre vor; Fabijan hat sich am 27.12.2026 für die Warnung entschieden.

## Rechte

| Recht            | Wer               | Wofür                                                    |
| ---------------- | ----------------- | -------------------------------------------------------- |
| `repairs:report` | alle              | Defekt oder Schaden melden, mit Foto                     |
| `repairs:read`   | Chef, Büro, Lager | Werkstattaufträge mit Fotos, Zeiten und Kosten           |
| `repairs:costs`  | Chef, Büro, Lager | Zeiten, Ersatzteile und Rechnungen eintragen             |
| `repairs:manage` | Chef, Lager       | Bearbeiten, Stand ändern, freigeben, ausmustern, löschen |

Techniker sehen am Gerät, was schon gemeldet ist, aber keine Kosten. Fahrzeuge melden sie vom Auftrag aus.

## Schritte

### A Datenbank und Fachlogik (`src/server/workshop`)

- [x] Tabellen, Firmentrennung, Rechte; läuft auf einer Datenbank mit Daten aus Phase 4
- [x] `blocking.ts`: Zustand aus offenen Aufträgen; `repairs.ts`, `entries.ts`
- [x] Freie Stückzahl, Fristen, Rücknahme, Fuhrparkkosten und Ausmustern angeschlossen
- **Prüfung:** jede Regel oben hat einen Test gegen echtes PostgreSQL, dazu Firmentrennung und Rollen

### B Oberfläche

- [x] Werkstatt: Liste mit Suche, fällige Prüfungen, abgeschlossene Aufträge
- [x] Defekt melden vom Gerät, Material, Fahrzeug, Auftrag und bei der Rücknahme
- [x] Werkstattauftrag mit Stand, Foto, Zeiten und Kosten
- [x] Historie mit Gesamtkosten an Gerät, Material und Fahrzeug
- [x] „Heute“ zeigt offene Werkstattaufträge

## Worauf bei der Prüfung besonders zu achten ist

- Zwei offene Aufträge am selben Gerät: Erst die zweite Freigabe macht es wieder frei.
- Zwei Leute melden gleichzeitig: Jeder Auftrag hat seine eigene Nummer.
- Mehr Stück defekt gemeldet, als da sind; Zählung im Lager, während ein Teil in der Werkstatt ist.
- Ein Techniker öffnet die Adresse eines Werkstattauftrags oder seines Fotos.
- Nach einem Fehler im Formular ist das schon aufgenommene Foto noch da.
