# Phase 3: Aufträge und Verfügbarkeit – Detailplan

**Ziel:** Für jeden Tag ist sichtbar, was frei ist, und ein Auftrag läuft von der Buchung bis zur Rückgabe.

**Grundlage:** freigegebener Plan, dazu die [Regeln für alle Phasen](phase-1-fundament.md#regeln-für-alle-phasen).

**Nicht in dieser Phase:** Fahrzeuge auf Aufträgen (Phase 4), Defektmeldung mit Foto und Sperre durch die Werkstatt (Phase 5), Personal auf Aufträgen (Phase 6), Angebot, Auftragsbestätigung und Lieferschein (Phase 7), Zumietung und Plantafel (Phase 8).

## Begriffe und Tabellen

| In der Oberfläche  | Tabelle        | Inhalt                                                                              |
| ------------------ | -------------- | ----------------------------------------------------------------------------------- |
| Kunde              | `customers`    | Name, Ansprechpartner, E-Mail, Telefon, Adresse, Notiz                              |
| Auftrag            | `orders`       | Nummer, Name, Veranstaltung oder Verleih, Kunde, Ort, Zeitraum mit Uhrzeit, Stand   |
| Gebuchtes Material | `bookings`     | Ein Material mit Stückzahl oder ein ganzes Case, je Auftrag                         |
| Ausgegebenes       | `issued_items` | Was wirklich geladen wurde: Gerät, Menge oder Case, davon zurück und davon verloren |

Verfügbarkeit wird nie gespeichert, sondern aus Bestand, Buchungen und Ausgaben berechnet.

## Regeln

1. **Stand eines Auftrags:** vorgemerkt, fest gebucht oder abgesagt. Er gilt für alles, was am Auftrag hängt. „Unterwegs“, „Zurück“ und „Überfällig“ ergeben sich aus den Scans.
2. **Zeitraum** geht von der Abfahrt oder Abholung bis zur Rückkehr oder Rückgabe. Beide Tage zählen ganz mit, auch bei der Miete.
3. **Frei** ist der einsatzbereite Bestand ohne alles, was an dem Tag vorgemerkt oder fest gebucht ist. Defekte und ausgemusterte Geräte zählen nicht zum Bestand.
4. **Überziehen** ist erlaubt (Fabijans Vorgabe). Wer mehr bucht, als frei ist, bekommt eine Meldung mit Tag und Fehlmenge und bucht mit einem zweiten Klick trotzdem. Danach steht der Hinweis an beiden Aufträgen und unter „Engpässe“, solange er stimmt.
5. **Ein Case** wird als Ganzes gebucht. Es zählt selbst als ein Stück und nimmt seinen einsatzbereiten Inhalt mit. Sein Mietpreis ist die Summe des Inhalts.
6. **Welches Gerät mitgeht,** entscheidet erst der Scan beim Laden. Geladen wird nur, was fest gebucht ist. Etwas, das nicht auf der Liste steht, geht nach einer Rückfrage mit.
   Bei Kabeln und Ähnlichem ist egal, welches mitgeht: Mit „Beim Verleih nur zählen“ am Material (`articles.counted_only`) zählt beim Laden und bei der Rücknahme nur die Stückzahl. Die Geräte behalten ihre Nummern für Prüfungen und Werkstatt, defekte zählen nicht als frei. Steckt ein solches Gerät in einem Case, geht es weiter einzeln mit dem Case mit. Vor dem Laden nennt CrewStage die Nummern, deren Prüfung bis zur Rückkehr abläuft.
7. **Ein Gerät ist höchstens auf einem Auftrag unterwegs.** Das sichert die Datenbank, auch wenn zwei Leute gleichzeitig scannen.
8. **Zurück ist frei.** Was zurückgescannt ist, zählt sofort wieder als frei. Was nach dem Rückgabetag noch fehlt, ist an keinem Tag frei, bis es zurück oder als verloren ausgebucht ist.
9. **Verloren** mustert ein Gerät aus und zieht eine Menge vom Bestand ab. Bei nur gezählten Geräten steht noch nicht fest, welche Nummer fehlt. Sie gelten als vermisst (`articles.missing`) und nicht als frei, bis jemand eins davon ausmustert oder es wieder auftaucht.
10. **Nicht jeder scannt.** Ohne einen Scan gilt der Auftrag nach dem Rückgabetag einfach als vorbei.
11. **Löschen** geht nur, solange nichts geladen wurde. Danach wird abgesagt. Ein Case, das in Aufträgen steht, wird aufgelöst statt gelöscht.

## Rechte

| Recht              | Wer               | Wofür                                                      |
| ------------------ | ----------------- | ---------------------------------------------------------- |
| `orders:read`      | alle              | Fest gebuchte Aufträge und ihre Packlisten                 |
| `orders:read-all`  | Chef, Büro, Lager | Dazu Vorgemerktes und Abgesagtes, Engpässe                 |
| `orders:manage`    | Chef, Büro        | Aufträge und Buchungen anlegen und ändern                  |
| `orders:load`      | Chef, Lager       | Laden, zurücknehmen, als verloren ausbuchen                |
| `customers:manage` | Chef, Büro        | Kunden mit Kontaktdaten; andere sehen am Auftrag den Namen |

Mietpreise am Auftrag sieht, wer `prices:manage` hat. Techniker sehen nur eigene Einsätze, sobald es mit Phase 6 eine Einplanung gibt; bis dahin alle fest gebuchten.

## Schritte

### A Datenbank und Fachlogik (`src/server/orders`)

- [x] Tabellen, Firmentrennung, Rechte; läuft auf einer Datenbank mit Daten aus Phase 2
- [x] `availability.ts`: reine Rechnung mit Tagen und Mengen; `demand.ts`: was wann gebraucht wird
- [x] `customers.ts`, `orders.ts`, `bookings.ts`, `loading.ts`
- **Prüfung:** jede Regel oben hat einen Test gegen echtes PostgreSQL, dazu Firmentrennung und Rollen

### B Oberfläche

- [x] Aufträge: Liste mit Suche, anlegen, bearbeiten, Stand ändern; Kunden; Engpässe
- [x] Material buchen mit freier Stückzahl im Zeitraum des Auftrags
- [x] Lager: „Frei pro Tag“ mit 14 Tagen auf einen Blick; am Material seine Buchungen, am Gerät sein Auftrag
- [x] Packliste zum Scannen am Handy und zum Drucken; Rücknahme per Scan
- [x] „Heute“: was rausgeht, was zurückkommt, was überfällig ist

## Worauf bei der Prüfung besonders zu achten ist

- Abhol- und Rückgabetag, Monats- und Jahreswechsel, Wechsel auf Sommerzeit.
- Dasselbe Material einzeln und im Case auf einem Auftrag.
- Zwei Leute laden gleichzeitig denselben Auftrag oder dasselbe Gerät auf zwei Aufträge.
- Zeitraum ändern oder abgesagten Auftrag wieder aufnehmen, während das Material woanders gebucht ist.
- Zählung im Lager, während ein Teil der Menge unterwegs ist.
- Datum und Uhrzeit auf dem Handy sind so hoch wie jedes andere Feld.
