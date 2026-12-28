# CrewStage

Verwaltungssoftware für Veranstaltungstechnik: Lager, Fuhrpark, Personal, Stunden, Werkstattaufträge und Angebote.

Stand: Phase 7, Angebote und Belege. Man kann sich anmelden, Leute einladen, Firmendaten mit Logo pflegen, den E-Mail-Versand einrichten und das Änderungsprotokoll lesen. Im Lager lassen sich Material, Einzelgeräte und Cases erfassen, Etiketten mit QR-Code drucken und am Handy scannen. Aufträge für Veranstaltungen und Verleih laufen von der Buchung über Packliste und Laden bis zur Rücknahme, und für jeden Tag ist zu sehen, was frei ist. Im Fuhrpark stehen Fahrzeuge mit Kosten, Kilometern und Papieren, sie werden mit Fahrer auf Aufträge gebucht. Prüfungen und andere Fristen für Fahrzeuge und Material stehen in einer Liste, und „Heute“ zeigt, was fällig ist. Defekte lassen sich mit Foto melden, auch gleich bei der Rücknahme. Daraus wird ein Werkstattauftrag mit Stand, Zeiten und Kosten, und bis zur Freigabe zählt das Gerät, die Menge oder das Fahrzeug nicht als frei. Personal wird auf Aufträge eingeplant, mit Hinweis bei doppelter Planung, Abwesenheit oder fehlender Führerscheinklasse; Qualifikationen und Unterweisungen haben ein Ablaufdatum. Ihre Stunden trägt jede Person selbst am Handy ein, mit laufender Uhr oder von Hand, dazu Urlaub und Krankmeldung. Das Büro gibt frei und sieht jeden Monat eine Übersicht. Aus einem Auftrag entstehen Angebot, Auftragsbestätigung und Lieferschein als PDF, in einer Vorlage mit eigenem Logo, eigenen Farben und Texten; sie gehen auf Wunsch gleich per E-Mail an den Kunden. Die Pläne stehen in [docs/plaene](docs/plaene).

## Starten

Nötig ist nur Docker.

```sh
scripts/init-env.sh           # legt .env mit zufälligen Passwörtern an
docker compose up --build -d --wait
```

Danach antwortet CrewStage unter <http://localhost:8080>.

Den Betreiber anlegen, also die Person, die CrewStage betreibt:

```sh
docker compose run --rm migrate node scripts/create-operator.ts \
  --name "Vor- und Nachname" --email name@example.com
```

Der Befehl gibt einen Link aus, über den der Betreiber sein Passwort festlegt. Hat er es vergessen, gibt derselbe Befehl einen neuen Link aus.

Der Betreiber hat unter `/betreiber` einen eigenen Bereich, getrennt von allen Firmen. Dort legt er seine eigene Firma und die Firmen anderer an und richtet das Postfach ein, über das CrewStage Einladungen verschickt. Solange keins eingetragen ist, zeigt CrewStage die Links zum Weitergeben an. In seine eigene Firma wechselt er über das Menü, mit demselben Login.

## Auf einem Server

In der `.env` drei Zeilen ändern, dann wie oben starten. Das Zertifikat für HTTPS holt der Webserver selbst.

```sh
SITE_ADDRESS=crewstage.example.com
HTTP_PORT=80
HTTPS_PORT=443
```

### Hinter Nginx Proxy Manager

Belegt schon ein Proxy die Ports 80 und 443, bleibt der mitgelieferte Webserver aus, und der Proxy holt das Zertifikat. Dafür kommen diese Zeilen in die `.env`:

```sh
SITE_ADDRESS=crewstage.example.com
COMPOSE_FILE=compose.yaml:compose.npm.yaml
PROXY_NETWORK=npm_default   # Docker-Netz des Proxys, siehe: docker network ls
```

Im Proxy Manager einen Proxy Host für die Domain anlegen: Schema `http`, Ziel `crewstage`, Port `3000`, mit SSL-Zertifikat und „Force SSL“. Ein anderer Proxy muss `Host`, `X-Forwarded-For` und `X-Forwarded-Proto` weitergeben und Uploads bis 20 MB zulassen.

### Neue Fassung einspielen

```sh
git pull
docker compose up --build -d --wait
```

Vorher eine Sicherung herunterladen, siehe unten. Eine Überwachung fehlt noch.

### Sicherung

Der Betreiber erstellt unter „Betreiber“, „Sicherung“ eine verschlüsselte Datei mit den Daten und Dateien aller Firmen und lädt sie herunter. So spielt man sie auf dem Server zurück, das ersetzt alle Daten:

```sh
docker compose build backup
docker compose stop app
docker compose run --rm -v "$PWD/crewstage-2027-01-04_0615.tar:/sicherung.tar:ro" backup restore-file
docker compose up -d --wait
```

Auf einem neuen Server vorher `docker compose run --rm migrate` aufrufen. Ohne den alten `SECRET_KEY` in der `.env` müssen gespeicherte E-Mail-Passwörter neu eingetragen werden.

#### Jede Nacht von selbst

Das ist freiwillig und zusätzlich möglich. Datenbank und Dateien werden jede Nacht um 3 Uhr verschlüsselt gesichert. Jede Sicherung wird zur Probe wiederhergestellt. Ein NAS holt sie ab, dafür muss im eigenen Netz kein Port offen sein. Auf dem Server als root:

```sh
scripts/nas-backup.sh                 # Sicherung einschalten, liegt in /var/backups/crewstage
docker compose up --build -d --wait   # sichert gleich zum ersten Mal
```

`scripts/nas-pull.sh` kommt auf das NAS und läuft dort einmal am Tag, am besten um 5 Uhr:

```sh
sh nas-pull.sh crewstage.example.com
```

Beim ersten Aufruf zeigt es den Befehl, der das NAS auf dem Server zulässt. Das NAS darf dort nur diesen einen Ordner lesen. Auf dem NAS wird nie etwas überschrieben oder gelöscht, auch wenn auf dem Server Sicherungen verschwinden. Der Ordner dort wächst also mit der Zeit.

Statt auf ein NAS kann die Sicherung an einen S3-kompatiblen Speicher gehen, siehe `.env.example`.

```sh
docker compose run --rm backup now       # sofort sichern
docker compose run --rm backup restore   # letzte Sicherung zurückholen, ersetzt alle Daten
docker compose up -d                     # danach wieder starten
```

Ist der ganze Server verloren: CrewStage neu einrichten, aber noch nicht starten, in der `.env` die alten Werte für `BACKUP_PASSWORD` und `SECRET_KEY` eintragen, `scripts/nas-backup.sh` aufrufen, den Inhalt des Ordners `sicherung` vom NAS nach `/var/backups/crewstage` kopieren und dann statt des ersten Starts:

```sh
docker compose build
docker compose run --rm migrate          # legt die Zugänge zur Datenbank an
docker compose run --rm backup restore
docker compose up -d --wait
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
