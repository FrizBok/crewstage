# Phase 4: Fuhrpark und Fristen – Detailplan

**Ziel:** Keine Prüfung läuft mehr unbemerkt ab, und für jeden Auftrag steht fest, welches Fahrzeug fährt.

**Grundlage:** freigegebener Plan, dazu die [Regeln für alle Phasen](phase-1-fundament.md#regeln-für-alle-phasen).

**Nicht in dieser Phase:** Schaden melden und Sperre durch die Werkstatt (Phase 5), Fristen für Personen und der Abgleich von Fahrer und Führerscheinklasse (Phase 6), Fahrzeuge in Angeboten (Phase 7), Plantafel, Auswertungen und Erinnerung per E-Mail (Phase 8). Fristen nach Kilometerstand gibt es noch nicht, nur nach Datum.

## Begriffe und Tabellen

| In der Oberfläche   | Tabelle           | Inhalt                                                                                                    |
| ------------------- | ----------------- | --------------------------------------------------------------------------------------------------------- |
| Fahrzeug            | `vehicles`        | Name, Kennzeichen, Fahrzeugart, eigen/geleast/gemietet, Nutzlast, Lademaße, Führerschein, Schein, Zustand |
| Kilometer, Kosten   | `vehicle_entries` | Ein Eintrag je Ablesung oder Beleg: Tag, Kilometerstand, Betrag, Liter, Beleg als Datei                   |
| Gebuchtes Fahrzeug  | `bookings`        | Dieselbe Tabelle wie beim Material, mit `vehicle_id` und freiwillig `driver_id`                           |
| Frist               | `deadlines`       | Art, Fälligkeit, Wiederholung in Monaten, Vorlauf der Erinnerung; hängt an Fahrzeug, Gerät oder Menge     |
| Erledigung, Prüfung | `deadline_checks` | Tag, Ergebnis, wer geprüft hat, Notiz und Prüfbericht als Datei                                           |

## Regeln

1. **Fahrzeuge zählen wie Material.** Ein Fahrzeug ist ein Stück, gerechnet wird in ganzen Tagen. Doppelt buchen geht nach einer Meldung und steht dann unter „Engpässe“. Ein defektes oder ausgemustertes Fahrzeug zählt nicht als frei.
2. **Läuft eine Frist bis zum Ende des Auftrags ab,** steht das beim Buchen und am Auftrag neben dem Fahrzeug. Es sperrt nichts.
3. **Kilometerstände steigen.** Eine Zahl, die nicht zu den Ablesungen davor und danach passt, wird abgelehnt.
4. **Eine Frist ist fällig,** sobald ihr Vorlauf beginnt, und überfällig ab dem Tag nach dem Fälligkeitstag. Beides steht auf „Heute“ und unter „Fristen“.
5. **Erledigt:** Mit Wiederholung rückt die Frist weiter, gerechnet ab dem Tag der Prüfung. Bei Haupt- und Sicherheitsprüfung gilt der letzte Tag des Monats, wie auf der Plakette. Ohne Wiederholung ist sie abgeschlossen.
6. **Nicht bestanden:** Die Frist bleibt offen, Gerät oder Fahrzeug gilt als defekt.
7. **Viele gleiche Geräte** bekommen eine Frist in einem Schritt und lassen sich zusammen abhaken. Jedes Gerät behält seine eigene Frist und seinen eigenen Nachweis. Kommen Geräte dazu, zeigt das Material, wie vielen die Frist noch fehlt. Beim Abhaken stehen offene Geräte vor den schon geprüften, und die Zahl am Ende der Nummer reicht zum Anhaken.
8. **Ausgemustertes** hat keine offenen Fristen mehr in der Liste.
9. **Laden mit abgelaufener Prüfung** geht erst nach einer Rückfrage.
10. **Nachweise bleiben.** Was eine dokumentierte Prüfung, Einträge oder Aufträge hat, wird ausgemustert statt gelöscht. Eine versehentliche Erledigung lässt sich zurücknehmen, solange keine neuere darauf folgt.

Die vorgeschlagenen Abstände sind übliche Werte und lassen sich je Frist ändern. Quellen: [Anlage VIII StVZO](https://www.gesetze-im-internet.de/stvzo_2012/anlage_viii.html) für Haupt- und Sicherheitsprüfung, § 57 DGUV Vorschrift 70 für die jährliche Prüfung von Fahrzeugen, [VBG](https://www.vbg.de/cms/_Resources/Persistent/4/2/a/9/42a9aa909f13b76026ecab8bcc03bd1f6203aa07/Sicherheit_bei_Veranstaltungen_und_Produktionen_Pruefung_elektrischer_Anlagen_und_Geraete.pdf) für elektrische Geräte bei Veranstaltungen.

## Rechte

| Recht              | Wer               | Wofür                                                |
| ------------------ | ----------------- | ---------------------------------------------------- |
| `fleet:read`       | Chef, Büro, Lager | Fahrzeuge mit Papieren ansehen                       |
| `fleet:manage`     | Chef, Lager       | Fahrzeuge anlegen, ändern, ausmustern                |
| `fleet:costs`      | Chef, Büro, Lager | Kilometer, Tankbelege und Kosten sehen und eintragen |
| `deadlines:read`   | Chef, Büro, Lager | Fristenliste und Prüfberichte                        |
| `deadlines:manage` | Chef, Lager       | Fristen anlegen, ändern, erledigen                   |

Fahrzeuge auf einen Auftrag bucht, wer `orders:manage` hat. Techniker sehen am Auftrag Fahrzeug und Fahrer und am Gerät, bis wann seine Prüfung gilt.

## Schritte

### A Datenbank und Fachlogik (`src/server/fleet`, `src/server/deadlines`)

- [x] Tabellen, Firmentrennung, Rechte; läuft auf einer Datenbank mit Daten aus Phase 3
- [x] `files.ts`: neben Bildern auch PDF
- [x] `vehicles.ts`, `entries.ts`, `deadlines.ts`, dazu `kinds.ts` mit Arten und üblichen Abständen
- [x] Fahrzeuge in `demand.ts`, `bookings.ts` und `orders.ts`; Rückfrage beim Laden in `loading.ts`
- **Prüfung:** jede Regel oben hat einen Test gegen echtes PostgreSQL, dazu Firmentrennung und Rollen

### B Oberfläche

- [x] Fuhrpark: Liste, Fahrzeug mit Fristen, Einsätzen, Kosten und Papieren
- [x] Fristen: gemeinsame Liste, anlegen, erledigen, auch für viele Geräte auf einmal; Abschnitt am Gerät und am Material
- [x] Auftrag: Fahrzeuge buchen, Fahrer eintragen; Fahrzeuge auf der Packliste
- [x] „Heute“ zeigt, was fällig ist
- [x] Menü: am Handy bleiben Heute, Aufträge, Lager und Scannen in der Leiste, der Rest liegt unter „Mehr“

## Worauf bei der Prüfung besonders zu achten ist

- Prüfung am 31. eines Monats, Schaltjahr, Jahreswechsel.
- Zwei Leute haken dieselbe Prüfung gleichzeitig ab: Sie darf nur einmal weiterrücken.
- Ein Kilometerstand mit Tippfehler, ein nachgetragener Tankbeleg von letzter Woche.
- Ein Prüfbericht als PDF vom PC und als Foto vom Handy; eine Datei, die nur so tut, als wäre sie ein PDF.
- Hundert Geräte mit derselben Frist bleiben in der Liste eine Zeile.
