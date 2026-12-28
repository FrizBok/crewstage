# Phase 7: Angebote und Belege – Detailplan

**Ziel:** Ein Angebot im eigenen Design geht an den Kunden. Nimmt er an, entsteht daraus die Auftragsbestätigung, und bei der Übergabe liegt ein Lieferschein dabei.

**Grundlage:** freigegebener Plan, dazu die [Regeln für alle Phasen](phase-1-fundament.md#regeln-für-alle-phasen).

**Nicht in dieser Phase:** Rechnungen (bleiben im bisherigen Programm), freies Verschieben von Blöcken, Annahme per Link, Übergabe an das Rechnungsprogramm, Angebotsquote, Zumietung (Phase 8), Kaution und Mietvertrag.

## Begriffe und Tabellen

| In der Oberfläche | Tabelle              | Inhalt                                                                                       |
| ----------------- | -------------------- | -------------------------------------------------------------------------------------------- |
| Leistung          | `services`           | Preisliste für Personal, Transport und anderes: Name, Beschreibung, Einheit, Preis           |
| Vorlage           | `document_templates` | Aussehen, Texte und Gültigkeit. Ohne eigene gilt die mitgelieferte                           |
| Beleg             | `documents`          | Angebot, Auftragsbestätigung oder Lieferschein, immer zu einem Auftrag                       |
| Nummernkreis      | `number_ranges`      | Muster und Startnummer je Belegart. Fehlt die Zeile, gilt `AN-`, `AB-` oder `LS-` mit Jahr   |
| Firmenangaben     | `companies`          | Dazu Inhaber oder Geschäftsführung, Registereintrag, Steuernummern, Bankverbindung, Webseite |

Die Positionen stehen als ein Stück JSON am Beleg und nicht in einer eigenen Tabelle: Sie werden immer zusammen gespeichert, gehören zu nichts anderem und ändern sich nach dem Fertigstellen nie mehr.

## Regeln

1. **Der Auftrag führt.** Ein neuer Beleg übernimmt Material und Cases aus den Buchungen, nach Gewerk gruppiert. Ändert sich der Auftrag danach, sagt der Entwurf, was abweicht, und übernimmt es auf Knopfdruck. Selbst geänderte Preise, Rabatte und Texte bleiben dabei stehen.
2. **Personal und Fahrzeuge** kommen als Leistungen aus der Preisliste, nie mit den internen Sätzen einzelner Personen.
3. **Preis einer Position:** Preis je Einheit mal Faktor ergibt den Einzelpreis, der mal Menge, abzüglich Rabatt. Der Faktor folgt aus den Miettagen, je nach Material voll oder nach Staffel, und lässt sich ändern. Auf dem Beleg steht der Einzelpreis für den ganzen Zeitraum. So geht Menge mal Einzelpreis immer auf.
4. **Gerundet** wird je Position auf ganze Cent, die Umsatzsteuer einmal auf die Summe. Optionale Positionen zählen nicht mit.
5. **Besteuerung:** Ein Entwurf folgt der Einstellung der Firma. Beim Fertigstellen wird sie am Beleg festgehalten und ändert sich nie mehr. Die Auftragsbestätigung zu einem Angebot übernimmt dessen Besteuerung.
6. **Kleinunternehmer:** Kein Steuersatz, kein Steuerbetrag, kein „netto“ und kein „inkl. MwSt.“, dafür der feste Hinweis auf die Steuerbefreiung nach § 19 UStG. Er lässt sich nicht abschalten.
7. **Fertig ist fertig.** Mit dem Fertigstellen entsteht das PDF und wird aufgehoben. Danach lässt sich nichts mehr ändern oder löschen. Für Änderungen gibt es eine neue Version mit derselben Nummer; ist die fertig, gilt die alte als ersetzt.
8. **Stand:** Entwurf, fertig, gesendet, dazu bei Angeboten angenommen oder abgelehnt.
9. **Annahme** bucht den Auftrag fest und legt die Auftragsbestätigung als Entwurf an. **Ablehnung** sagt auf Wunsch auch den Auftrag ab, dann ist das Material wieder frei.
10. **Lieferschein:** Ohne Preise, mit Feldern für beide Unterschriften. Ist schon geladen, steht darauf, was wirklich mitgeht, mit Geräte-IDs. Sonst steht darauf, was gebucht ist.
11. **Nummern** sind je Firma und Belegart fortlaufend. Steht das Jahr im Muster, beginnt die Zählung jedes Jahr neu.
12. **Vorschau und PDF** entstehen aus derselben Anordnung (`src/server/documents/layout.ts`). Was man sieht, wird gedruckt.
13. **E-Mail** geht über CrewStage oder das eigene Postfach, je nach Einstellung der Firma. Klappt der Versand nicht, bleibt der Beleg fertig und lässt sich noch einmal senden.

## Was auf dem Beleg stehen muss

- Angebote und Auftragsbestätigungen sind Geschäftsbriefe. GmbH und UG nennen Rechtsform, Sitz, Registergericht, Registernummer und alle Geschäftsführer (§ 35a GmbHG), eingetragene Kaufleute Firma, Ort, Gericht und Nummer (§ 37a HGB), alle anderen den Namen mit einem ausgeschriebenen Vornamen und die Anschrift. Quelle: [IHK Karlsruhe](https://www.ihk.de/karlsruhe/fachthemen/recht/gesellschaftsrecht-handelsrecht/handelsrecht/pflichtangaben-auf-geschaeftsbriefen-2459134). CrewStage hat dafür Felder und weist auf leere hin, prüft aber nicht, ob alles vollständig ist.
- Umsätze von Kleinunternehmern sind seit 2025 steuerfrei. Für Rechnungen verlangt [§ 34a UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__34a.html) einen Hinweis darauf; nach [Abschnitt 14.7a UStAE](https://datenbank.nwb.de/Dokument/378652_14___7a/) genügt eine Formulierung, die die Steuerfreiheit für Kleinunternehmer eindeutig nennt. Für Angebote gibt es keine eigene Vorschrift, CrewStage nimmt dieselbe Aussage. Vor „inkl. MwSt.“ bei Kleinunternehmern warnt die [IHK Osnabrück](https://www.ihk.de/osnabrueck/recht-und-fair-play/recht/internetrecht/preisangaben-bei-umsatzsteuer-befreiten-kleinunternehmern-1085390).

## Rechte

| Recht               | Wer               | Wofür                                                         |
| ------------------- | ----------------- | ------------------------------------------------------------- |
| `quotes:manage`     | Chef, Büro        | Angebote und Auftragsbestätigungen                            |
| `deliveries:manage` | Chef, Büro, Lager | Lieferscheine; ohne Preise, aber mit der Anschrift des Kunden |
| `templates:manage`  | Chef              | Vorlagen und Nummernkreise                                    |
| `prices:manage`     | Chef, Büro        | Wie bisher, jetzt auch die Preisliste                         |

## Schritte

### A Fachlogik (`src/server/documents`)

- [x] Tabellen, Firmentrennung, Rechte; läuft auf einer Datenbank mit Daten aus Phase 6, vorhandene Werte bleiben gleich
- [x] `totals.ts`: reine Rechnung; `from-order.ts`: Übernahme und Abgleich mit dem Auftrag
- [x] `layout.ts`, `pdf.ts`: Anordnung und PDF
- [x] `documents.ts`, `templates.ts`, `services.ts`, `numbers.ts`
- [x] E-Mails an Kunden mit PDF im Anhang
- **Prüfung:** jede Regel oben hat einen Test, dazu Firmentrennung und Rollen

### B Oberfläche

- [x] Angebote, Auftragsbestätigungen, Lieferscheine als Listen; Belege am Auftrag
- [x] Beleg bearbeiten mit Live-Vorschau, fertigstellen, senden, annehmen, ablehnen, neue Version
- [x] Preisliste
- [x] Vorlagen gestalten: Logo, Farben, Schrift, Blöcke, Spalten, Texte
- [x] Angaben für Belege und Nummernkreise in den Einstellungen

## Worauf bei der Prüfung besonders zu achten ist

- Umstellen der Besteuerung zwischen Entwurf, Angebot und Auftragsbestätigung.
- Lange Angebote über mehrere Seiten, lange Namen, leere Angaben, Firmen ohne Logo.
- Zwei Leute bearbeiten denselben Entwurf; doppelt getippt auf „Senden“.
- Jahreswechsel bei den Nummern.
- Lager sieht Lieferscheine, aber keine Angebote, auch nicht über die Adresse.
- Datumsfeld „Gültig bis“ auf dem Handy so hoch wie jedes andere Feld.
