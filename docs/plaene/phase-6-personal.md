# Phase 6: Personal und Stunden – Detailplan

**Ziel:** Jeder trägt seine Stunden am Handy ein, das Büro gibt frei und sieht den Monat. Für jeden Auftrag steht fest, wer dabei ist.

**Grundlage:** freigegebener Plan, dazu die [Regeln für alle Phasen](phase-1-fundament.md#regeln-für-alle-phasen).

**Nicht in dieser Phase:** Lohn, Zuschläge und Export, Sollzeiten, Überstundenkonto, Feiertage, halbe Urlaubstage, Einplanung für einzelne Tage eines Auftrags, Personal in Angeboten (Phase 7), Plantafel, Stunden je Veranstaltung, Benachrichtigungen (Phase 8). Löschfristen für Personaldaten legt CrewStage noch nicht selbst fest.

## Begriffe und Tabellen

| In der Oberfläche   | Tabelle          | Inhalt                                                                                                |
| ------------------- | ---------------- | ----------------------------------------------------------------------------------------------------- |
| Person              | `users`          | Wie bisher: Name, E-Mail, Rollen. Wer einen Zugang hat, gehört zum Personal                           |
| Personalangaben     | `employees`      | Höchstens eine Zeile je Person: Beschäftigung, Kontakt, Führerscheinklassen, interner Satz            |
| Qualifikation       | `qualifications` | Zum Beispiel Staplerschein oder Rigging, mit Nachweis als Datei                                       |
| Gültig bis, Fristen | `deadlines`      | Dieselbe Tabelle wie bei Fahrzeugen, jetzt auch mit `user_id`; `qualification_id` bei Ablaufdaten     |
| Eingeplant          | `bookings`       | Dieselbe Tabelle wie bei Material und Fahrzeugen, jetzt auch mit `user_id` und der Aufgabe (`job`)    |
| Abwesenheit         | `absences`       | Urlaub, krank oder anderes, von bis, beantragt, genehmigt oder abgelehnt                              |
| Stundeneintrag      | `time_entries`   | Beginn, Ende, Pause, freiwillig Auftrag oder Werkstattauftrag, Freigabe. Ohne Ende läuft die Uhr noch |

## Regeln

1. **Uhr:** Beginnen, Pause, Weiter, Feierabend. Je Person läuft höchstens eine. Nach 24 Stunden muss man das Ende selbst eintragen.
2. **Nachtragen** geht für heute und früher. Liegt das Ende vor dem Beginn, ist der nächste Tag gemeint. Der Eintrag zählt zu dem Tag, an dem er beginnt. Zwei Einträge einer Person überschneiden sich nie.
3. **Gerechnet wird mit der wirklichen Dauer,** auch in den Nächten der Zeitumstellung.
4. **Freigegebenes ist gesperrt,** für alle. Wer freigeben darf, kann die Freigabe zurücknehmen und dann ändern. Freigegeben wird nur, was man gesehen hat: Hat sich ein Eintrag inzwischen geändert, kommt eine Meldung.
5. **Wer entscheidet:** Das Büro gibt Stunden frei und genehmigt Urlaub für alle ohne Rolle Büro oder Chef. Über die übrigen und sich selbst entscheidet der Chef.
6. **Hinweise** bei fehlender Pause (über 6 Stunden 30 Minuten, über 9 Stunden 45 Minuten) und bei mehr als 10 Stunden am Tag. Lücken zwischen zwei Einträgen ab 15 Minuten zählen als Pause. Für freie Mitarbeiter gibt es keine Hinweise. Nichts wird gesperrt.
7. **Urlaub** wird beantragt und genehmigt oder abgelehnt. **Krankmeldungen** gelten sofort. Zählen tut nur Genehmigtes. Krank geht vor Urlaub.
8. **Tage im Monat:** Bei Abwesenheiten zählen Montag bis Freitag, Feiertage werden nicht abgezogen.
9. **Eingeplant** wird für den ganzen Auftrag und in ganzen Tagen. Wer schon woanders eingeplant, abwesend oder gesperrt ist, lässt sich nach einer Meldung trotzdem einplanen; danach steht es unter „Engpässe“. Den Grund einer Abwesenheit sehen nur Chef und Büro.
10. **Fahrer** sind nicht automatisch eingeplant, denn bei einem Verleih fahren sie nur am ersten und letzten Tag. Fehlt die nötige Führerscheinklasse in den Personalangaben, steht das am Fahrzeug.
11. **Techniker sehen nur eigene Einsätze:** fest gebuchte Aufträge, für die sie eingeplant sind oder fahren.
12. **Ablaufende Qualifikationen,** Unterweisung und Führerscheinkontrolle stehen in der gemeinsamen Fristenliste, aber nur für Chef und Büro.
13. **Stunden auf einem Werkstattauftrag** stehen dort bei den Zeiten und zählen in dessen Arbeitszeit mit.

Quellen: Pausen nach [§ 4 ArbZG](https://www.buzer.de/4_ArbZG.htm), höchstens 10 Stunden nach § 3 ArbZG, Führerscheinklassen nach [§ 6 FeV](https://www.gesetze-im-internet.de/fev_2010/__6.html). Eine elektronische Form der Zeiterfassung ist Ende 2026 noch nicht Pflicht, Beginn, Ende und Dauer müssen aber schon erfasst werden.

## Rechte

| Recht           | Wer        | Wofür                                                                                |
| --------------- | ---------- | ------------------------------------------------------------------------------------ |
| `hours:own`     | alle       | Eigene Stunden eintragen, Urlaub beantragen, krankmelden                             |
| `hours:approve` | Chef, Büro | Stunden und Abwesenheiten aller sehen, eintragen, freigeben                          |
| `staff:read`    | Chef, Büro | Personal mit Telefon, Qualifikationen und Fristen                                    |
| `staff:manage`  | Chef       | Personalangaben ändern; Anschrift, Notfallkontakt, Notiz, Satz und Nachweise ansehen |

Einplanen darf, wer `orders:manage` hat.

## Schritte

### A Datenbank und Fachlogik (`src/server/staff`, `src/server/orders/crew.ts`)

- [x] Tabellen, Firmentrennung, Rechte; läuft auf einer Datenbank mit Daten aus Phase 5, vorhandene Werte bleiben gleich
- [x] `worktime.ts`: reine Rechnung; `hours.ts`, `absences.ts`, `people.ts`
- [x] Verfügbarkeit, Engpässe, Fristen und Werkstattzeiten angeschlossen
- **Prüfung:** jede Regel oben hat einen Test gegen echtes PostgreSQL, dazu Firmentrennung und Rollen

### B Oberfläche

- [x] Uhr auf „Heute“ und unter „Stunden“; Monat ansehen, nachtragen, drucken
- [x] Freigeben, Monatsübersicht aller
- [x] Abwesenheiten beantragen und entscheiden
- [x] Personal: Liste, Person mit Qualifikationen, Fristen, Einsätzen
- [x] Auftrag: Personal einplanen; Hinweis zum Führerschein beim Fahrer

## Worauf bei der Prüfung besonders zu achten ist

- Schicht über Mitternacht, über den Monatswechsel und in der Nacht der Zeitumstellung.
- Doppelt getippt auf „Beginnen“ oder „Feierabend“; Uhr am nächsten Tag vergessen.
- Freigeben, während jemand den Eintrag noch ändert.
- Ein Techniker öffnet die Adresse fremder Stunden, einer Person oder eines fremden Auftrags.
- Lager sieht, dass jemand nicht frei ist, aber nicht, warum.
- Uhrzeitfelder auf dem Handy sind so hoch wie jedes andere Feld.
