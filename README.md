# CrewStage

Verwaltungssoftware für Veranstaltungstechnik: Lager, Fuhrpark, Personal, Stunden, Werkstattaufträge und Angebote.

Stand: Phase 1, Fundament. Man kann sich anmelden, Leute einladen, Firmendaten mit Logo pflegen, den E-Mail-Versand einrichten und das Änderungsprotokoll lesen. Lager, Aufträge und alles Weitere folgen. Der Plan steht in [docs/plaene/phase-1-fundament.md](docs/plaene/phase-1-fundament.md).

## Starten

Nötig ist nur Docker.

```sh
scripts/init-env.sh           # legt .env mit zufälligen Passwörtern an
docker compose up --build -d --wait
```

Danach antwortet CrewStage unter <http://localhost:8080>.

Die erste Firma mit ihrem Chef anlegen:

```sh
docker compose run --rm migrate node scripts/create-company.ts \
  --firma "Meine Firma" --chef "Vor- und Nachname" --email chef@example.com --betreiber
```

Der Befehl gibt einen Link aus, über den der Chef sein Passwort festlegt. `--betreiber` gibt Zugriff auf den zentralen E-Mail-Versand und gehört nur zu der Person, die CrewStage betreibt. Weitere Firmen legt der Betreiber in CrewStage unter „Einstellungen“ und „Alle Firmen“ an.

Alle anderen lädt der Chef unter „Einstellungen“ ein. Solange der Betreiber dort unter „CrewStage-Versand“ kein Postfach eingetragen hat, zeigt CrewStage die Links zum Weitergeben an, statt sie zu verschicken.

## Auf einem Server

In der `.env` drei Zeilen ändern, dann wie oben starten. Das Zertifikat für HTTPS holt der Webserver selbst.

```sh
SITE_ADDRESS=crewstage.example.com
HTTP_PORT=80
HTTPS_PORT=443
```

Auf einem echten Server ist das noch nicht erprobt, und eine Überwachung fehlt noch. Bis dahin gehören keine echten Daten hinein.

### Sicherung

Mit `COMPOSE_PROFILES=backup` und den `BACKUP_`-Zeilen in der `.env` gehen Datenbank und Dateien jede Nacht verschlüsselt an einen S3-kompatiblen Speicher. Jede Sicherung wird zur Probe wiederhergestellt.

```sh
docker compose run --rm backup now       # sofort sichern
docker compose run --rm backup restore   # letzte Sicherung zurückholen, ersetzt alle Daten
docker compose up -d                     # danach wieder starten
```

`BACKUP_PASSWORD` und `SECRET_KEY` außerhalb des Servers aufheben. Ohne das erste ist keine Sicherung lesbar, ohne das zweite müssen gespeicherte E-Mail-Passwörter neu eingetragen werden.

## Entwickeln

Nötig sind Docker und Node.js 26.

```sh
npm ci
npm run db:up        # nur die Datenbank, erreichbar auf dem eigenen Rechner
npm run db:migrate
npm run dev          # http://localhost:3000
```

| Befehl                              | Zweck                                                   |
| ----------------------------------- | ------------------------------------------------------- |
| `npm test`                          | Tests gegen eine eigene, frische Datenbank je Lauf      |
| `npm run lint`, `npm run typecheck` | Code prüfen                                             |
| `npm run format`                    | Code einheitlich formatieren                            |
| `npm run db:generate`               | Migration aus Änderungen an `src/db/schema.ts` erzeugen |
| `sh tests/smoke.sh`                 | Den ganzen Docker-Aufbau starten, prüfen und wegräumen  |
| `E2E=1 sh tests/smoke.sh`           | Dasselbe, dazu die Oberfläche im Browser durchklicken   |

Wer eine Tabelle anlegt, hält sich an die [Regeln für alle Phasen](docs/plaene/phase-1-fundament.md#regeln-für-alle-phasen). Die Tests prüfen das.

## Aufbau

| Ort                      | Inhalt                                                  |
| ------------------------ | ------------------------------------------------------- |
| `src/app`                | Seiten und Schnittstellen (Next.js)                     |
| `src/server`             | Fachlogik und Rechte                                    |
| `src/db`                 | Tabellen, Zugriff je Firma, Migration                   |
| `emails`                 | Vorlagen der E-Mails                                    |
| `drizzle`                | Migrationen als SQL, dort steht auch die Firmentrennung |
| `compose.yaml`, `deploy` | Betrieb mit Docker                                      |
