# Phase 1: Fundament – Detailplan

**Ziel:** CrewStage läuft unter eigener Adresse, der Chef meldet sich an und lädt seine Leute ein. Die Daten jeder Firma sind auf Datenbankebene getrennt.

**Aufbau:** Eine Next.js-Anwendung, eine PostgreSQL-Datenbank, ein vorgeschalteter Webserver (Caddy), alles über eine Docker-Compose-Datei. Die Anwendung verbindet sich mit einer Datenbankrolle ohne Sonderrechte; welche Zeilen sie sieht, entscheidet PostgreSQL per Row Level Security.

**Versionen (Stand 27.12.2026):** Node 26 LTS, Next.js 16.5, React 19.3, TypeScript 6.0, PostgreSQL 18, Drizzle ORM 0.45, Vitest 5, Caddy 2. TypeScript 7 bleibt vorerst außen vor, weil die Lint-Werkzeuge von Next.js es noch nicht unterstützen.

## Regeln für alle Phasen

1. Jede Tabelle hat `id uuid` und `company_id uuid not null`. Einzige Ausnahme ist `companies` selbst.
2. Jede neue Tabelle ruft in ihrer Migration `app.protect_table('…')` auf. Das schaltet die Firmentrennung und das Änderungsprotokoll ein. Danach folgen die `grant`-Zeilen für `crewstage_app`.
3. Verweise zwischen Tabellen laufen immer über `(company_id, id)`, nie nur über `id`. PostgreSQL prüft Fremdschlüssel an der Firmentrennung vorbei; ein einfacher Verweis könnte auf eine fremde Firma zeigen.
4. Die Anwendung greift nur über `withTenant()` auf Firmendaten zu. Ohne gesetzte Firma liefert die Datenbank keine Zeile.
5. Rechte werden über `can(rollen, recht)` geprüft, nicht über Vergleiche mit Rollennamen.
6. `tests/tenant-guard.test.ts` prüft 1 bis 3 am fertigen Schema. Eine vergessene Regel lässt die Tests fehlschlagen.

## Teil A: ohne Oberfläche

### A1 Projektgerüst und Docker

- [x] Next.js mit TypeScript, Lint, Formatierung, Tests
- [x] `Dockerfile` mit zwei Zielen: `app` (Anwendung) und `migrate` (Datenbank vorbereiten)
- [x] `compose.yaml`: Reihenfolge Datenbank → Migration → Anwendung → Webserver; die Datenbank hat keinen Anschluss nach außen
- [x] `/api/health` antwortet 200, wenn die Datenbank erreichbar ist, sonst 503 ohne Details
- **Prüfung:** `docker compose up --build --wait` auf einem leeren Rechner, danach `curl /api/health`

### A2 Datenbank und Firmentrennung

- [x] Datenbankrollen: `crewstage_owner` (Tabellen anlegen) und `crewstage_app` (Anwendung), beide ohne Umgehung der Firmentrennung
- [x] Tabellen `companies` und `users`; `app.protect_table()`; `withTenant()`
- [x] Firma mit ihrem ersten Chef anlegen, siehe B5
- **Prüfung:** Lesen, Ändern, Löschen und Anlegen über Firmengrenzen hinweg scheitern; parallele Zugriffe mehrerer Firmen vermischen sich nicht; ohne Firma kommt nichts zurück

### A3 Rollen und Änderungsprotokoll

- [x] Vier Rollen `chef`, `buero`, `lager`, `techniker`, eine Person kann mehrere haben; die Rechte von Phase 1 in `src/server/permissions.ts`
- [x] `audit_log`: wer, wann, was, alter und neuer Wert, per Trigger geschrieben
- **Prüfung:** Die Anwendung kann das Protokoll lesen, aber weder ändern noch löschen noch selbst beschreiben

### A4 Automatische Prüfung

- [x] GitHub Actions: Lint, Typen, Tests gegen echtes PostgreSQL, Start des ganzen Docker-Aufbaus

## Teil B: Anmeldung, Dateien, E-Mail, Sicherung

### B1 Anmeldung

- [x] E-Mail und Passwort, Einladung und neues Passwort per Link, keine Selbstregistrierung
- [x] Beim Anmelden ist die Firma noch unbekannt. Dafür gibt es eine dritte Datenbankrolle `crewstage_auth` mit eigenem Schema `auth` für Sitzungen, Zugangsdaten und Links.
- [ ] Optionaler zweiter Faktor
- **Abweichung vom ersten Entwurf:** eigene, kleine Anmeldung statt Better Auth. Die Bibliothek hätte eigene Nutzertabellen ohne Firmentrennung mitgebracht. Passwörter liegen als scrypt-Hash vor, Sitzungen und Links nur als SHA-256.
- **Prüfung:** abgelaufene und schon benutzte Einladung; gesperrter Nutzer verliert die laufende Sitzung; der letzte Chef kann weder gesperrt noch herabgestuft werden; zu viele Fehlversuche werden gebremst.

### B2 Dateien

- [x] Ablage in einem eigenen Docker-Volume hinter einer schmalen Schnittstelle. Ein eigener Speicherdienst wäre bei einem Server nur ein weiteres Teil, das ausfallen kann; über die Schnittstelle lässt er sich später ergänzen.
- **Prüfung:** Datei einer fremden Firma nicht abrufbar; zu große und nicht erlaubte Dateiarten werden abgelehnt.

### B3 Sicherung

- [x] Datenbank und Dateien jede Nacht verschlüsselt an einen zweiten Ort, jede Sicherung wird zur Probe wiederhergestellt
- **Prüfung:** sichern, alles zerstören, wiederherstellen, anmelden

### B4 E-Mail-Versand

- [x] Zentrales Postfach von CrewStage, das nur der Betreiber ändert. Einladungen und Passwort-Mails laufen immer darüber.
- [x] Jede Firma wählt, ob ihre eigenen Mails über CrewStage oder über ihr eigenes Postfach gehen. Über CrewStage steht der Firmenname als Absender und die Firmenadresse als Antwortadresse.
- [x] Test-Mail, Passwörter verschlüsselt und nie wieder angezeigt
- [x] Vorlagen aus dem Designsystem im Ordner `emails`

### B5 Betreiber und Firmen

- [x] Der Betreiber hat einen eigenen Bereich unter `/betreiber` und gehört zu keiner Firma. Beim Einrichten entsteht nur sein Zugang.
- [x] Nur er legt Firmen an, keine offene Registrierung. Der erste Chef bekommt eine Einladung und richtet alles Weitere selbst ein.
- [x] In seiner eigenen Firma ist er Chef, mit demselben Login. `auth.accounts` ist der Login, `users` der Zugang zu einer Firma.
- [x] In der Datenbank legt nur die Funktion `app.create_company` Firmen an, die den Betreiber selbst noch einmal prüft.
- **Prüfung:** Chefs sehen den Bereich nicht, auch kein zweiter Chef in der Firma des Betreibers, und sie können sein Passwort nicht zurücksetzen; bei vergebener E-Mail bleibt keine halbe Firma zurück; nach angenommener Einladung kommt der Betreiber nicht mehr an den Zugang.

## Teil C: Oberfläche nach dem Designsystem

- [x] Anmeldung, Link annehmen, Navigation, Nutzer, Firma mit Logo, E-Mail, Änderungsprotokoll, Profil; hell und dunkel, PC und Handy
- [x] Farben, Schriften und Abstände an einer Stelle: `src/app/styles`
- Datum und Uhrzeit überall mit `cs-datetime` und `cs-when`, nie `datetime-local`, sonst werden die Felder auf iOS und Android zu groß.

## Teil D: mit Zugang zum Server

- [x] Sicherung von Hand: Der Betreiber erstellt sie verschlüsselt in der Oberfläche und lädt sie herunter
- [x] Nächtliche Sicherung in einen Ordner, den ein NAS nur lesend abholt
- [ ] Domain und HTTPS, Postfach, Updates mit einem Befehl und Weg zurück, Überwachung von außen, getrennte Testumgebung
- [ ] Datums- und Uhrzeitfelder auf einem echten iPhone und einem echten Android-Gerät ansehen
- [ ] Jede Mail einmal an Outlook, Gmail und Apple Mail schicken, hell und dunkel
- **Nötig:** Zugang zum Server, Domain, Postfach für den Versand.

## Worauf bei der Prüfung besonders zu achten ist

- E-Mail in anderer Groß- und Kleinschreibung darf keinen zweiten Zugang ergeben (A2).
- Bricht ein Vorgang ab, darf die gesetzte Firma nicht an der Verbindung hängen bleiben (A2).
- Speichern ohne Änderung erzeugt keinen Protokolleintrag (A3).
- Startet der Server neu oder läuft die Migration doppelt, bleibt alles heil (A1).
- Fällt die Datenbank kurz aus, fängt sich die Anwendung ohne Neustart (A1).
