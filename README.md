# CrewStage

Verwaltungssoftware für Veranstaltungstechnik: Lager, Fuhrpark, Personal, Stunden, Werkstattaufträge und Angebote.

Stand: Phase 1, Fundament. Es gibt den Server, die Datenbank mit getrennten Firmen und das Änderungsprotokoll, aber noch keine Anmeldung und keine Oberfläche. Der Plan steht in [docs/plaene/phase-1-fundament.md](docs/plaene/phase-1-fundament.md).

## Starten

Nötig ist nur Docker.

```sh
scripts/init-env.sh           # legt .env mit zufälligen Passwörtern an
docker compose up --build -d --wait
```

Danach antwortet CrewStage unter <http://localhost:8080>.

Eine Firma mit ihrem ersten Chef anlegen:

```sh
docker compose run --rm migrate node scripts/create-company.ts \
  --firma "Meine Firma" --chef "Vor- und Nachname" --email chef@example.com
```

## Auf einem Server

In der `.env` drei Zeilen ändern, dann wie oben starten. Das Zertifikat für HTTPS holt der Webserver selbst.

```sh
SITE_ADDRESS=crewstage.example.com
HTTP_PORT=80
HTTPS_PORT=443
```

Noch nicht enthalten sind Sicherung, Überwachung und E-Mail-Versand. Bis dahin gehören keine echten Daten hinein.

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

Wer eine Tabelle anlegt, hält sich an die [Regeln für alle Phasen](docs/plaene/phase-1-fundament.md#regeln-für-alle-phasen). Die Tests prüfen das.

## Aufbau

| Ort                      | Inhalt                                                  |
| ------------------------ | ------------------------------------------------------- |
| `src/app`                | Seiten und Schnittstellen (Next.js)                     |
| `src/server`             | Fachlogik und Rechte                                    |
| `src/db`                 | Tabellen, Zugriff je Firma, Migration                   |
| `drizzle`                | Migrationen als SQL, dort steht auch die Firmentrennung |
| `compose.yaml`, `deploy` | Betrieb mit Docker                                      |
