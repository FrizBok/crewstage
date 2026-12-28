# E-Mail-Vorlagen

Zu jeder Mail gehören `<name>.html`, `<name>.txt` und der Betreff in `betreff.json`. `src/server/mail-templates.ts` setzt die Werte für `{{platzhalter}}` ein und maskiert sie im HTML. Ein Platzhalter ohne Wert ist ein Fehler. `{{#name}} … {{/name}}` erscheint nur mit Wert, `{{^name}} … {{/name}}` nur ohne.

Die Vorlagen stammen aus dem Designsystem von CrewStage. Die Texte sagen Verhalten zu, das stimmen muss: Links funktionieren nur einmal, und das bisherige Passwort gilt, bis ein neues festgelegt ist.

`firma` lädt den ersten Chef einer neuen Firma ein, `einladung` alle weiteren Leute.

`angebot`, `auftragsbestaetigung` und `lieferschein` gehen an Kunden, mit Logo und Farbe der Firma und dem PDF im Anhang (`src/server/documents/mail.ts`). Zwei Stellen weichen vom Designsystem ab: Der Ort fehlt, wenn keiner eingetragen ist, und „inkl. MwSt.“ steht nur bei Firmen, die Umsatzsteuer berechnen.
