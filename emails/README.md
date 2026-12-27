# E-Mail-Vorlagen

Zu jeder Mail gehören `<name>.html`, `<name>.txt` und der Betreff in `betreff.json`. `src/server/mail-templates.ts` setzt die Werte für `{{platzhalter}}` ein und maskiert sie im HTML. Ein Platzhalter ohne Wert ist ein Fehler.

Die Vorlagen stammen aus dem Designsystem von CrewStage. Die Texte sagen Verhalten zu, das stimmen muss: Links funktionieren nur einmal, und das bisherige Passwort gilt, bis ein neues festgelegt ist.

`firma` lädt den ersten Chef einer neuen Firma ein, `einladung` alle weiteren Leute.

Angebot, Auftragsbestätigung und Lieferschein kommen mit den Belegen in Phase 7 dazu.
