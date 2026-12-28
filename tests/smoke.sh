#!/bin/sh
# Startet den ganzen Docker-Aufbau getrennt von allem anderen, prüft ihn von außen und räumt ihn weg.
# Mit E2E=1 klickt zusätzlich ein Browser die Oberfläche durch (braucht npm ci und Playwright).
set -eu
cd "$(dirname "$0")/.."

export COMPOSE_PROJECT_NAME=crewstage-smoke
export SITE_ADDRESS=:80 HTTP_PORT=18080 HTTPS_PORT=18443
export POSTGRES_PASSWORD=smoke-admin DB_OWNER_PASSWORD="smoke'owner" DB_APP_PASSWORD=smoke-app
export DB_AUTH_PASSWORD=smoke-auth SECRET_KEY=$(printf '0%.0s' $(seq 64))
export COMPOSE_PROFILES= BACKUP_DIR= BACKUP_REPOSITORY= BACKUP_PASSWORD=smoke-backup
url=http://localhost:$HTTP_PORT

cleanup() {
  status=$?
  [ "$status" -eq 0 ] || docker compose logs --tail 40
  docker rm -f crewstage-smoke-other >/dev/null 2>&1
  docker compose --profile backup --profile caddy down --volumes --timeout 2 >/dev/null 2>&1
  docker network rm crewstage-smoke-proxy >/dev/null 2>&1
  docker volume rm -f crewstage-smoke-nas >/dev/null 2>&1
  exit "$status"
}
trap cleanup EXIT

fail() {
  echo "FEHLER: $1"
  exit 1
}

health() {
  curl -s -o /dev/null -m 15 -w '%{http_code}' "$url/api/health" || true
}

wait_for_health() {
  for _ in $(seq 30); do
    [ "$(health)" = "$1" ] && return 0
    sleep 1
  done
  fail "/api/health liefert nicht $1"
}

docker compose --profile backup build
docker compose up -d --wait --quiet-pull || fail "Der Aufbau startet nicht"

wait_for_health 200
curl -fsL "$url/" | grep -q Anmelden || fail "Anmeldung fehlt"
echo "ok: läuft über den Webserver"

[ -z "$(docker compose port db 5432 2>/dev/null | grep -v ':0$')" ] || fail "Datenbank ist von außen erreichbar"
echo "ok: Datenbank ohne Anschluss nach außen"

docker compose exec -T app sh -c '[ "$(id -u)" != 0 ] && ! env | grep -qE "POSTGRES_PASSWORD|DB_OWNER|BACKUP"' ||
  fail "Die Anwendung läuft als root oder kennt zu viele Passwörter"
echo "ok: Anwendung ohne Sonderrechte"

docker compose run --rm backup now >/dev/null && fail "Eine leere Datenbank wurde gesichert"
echo "ok: sichert keine leere Datenbank"

link=$(docker compose run --rm migrate node scripts/create-operator.ts \
  --name "Test Chef" --email chef@example.com | grep -o 'http[^ ]*/passwort/[^ ]*') ||
  fail "Betreiber anlegen"
curl -fs "$link" | grep -q "Hallo.*Test Chef" || fail "Einladungslink"
docker compose run --rm migrate >/dev/null || fail "Zweite Migration"
echo "ok: Betreiber angelegt, Migration wiederholbar"

if [ "${E2E:-}" = 1 ]; then
  E2E_BASE_URL=$url E2E_EMAIL=chef@example.com E2E_LINK=$link npx playwright test --trace off ||
    fail "Oberfläche"
  echo "ok: Oberfläche durchgeklickt"
fi

backup() {
  docker compose run --rm backup "$@"
}
# Ein Ort für Sicherungen und ein NAS, das nur zur Gruppe des Ordners gehört.
nas_group=4711
as_nas() {
  docker run --rm --user "$1" -v crewstage-smoke_backup_repository:/server -v crewstage-smoke-nas:/nas \
    postgres:18-alpine sh -c "$2"
}
query() {
  docker compose exec -T db psql -U postgres -d crewstage -Atc "$1"
}
file_count() {
  docker compose exec -T app sh -c 'find /data/files -type f | wc -l'
}
# Von Hand: erstellen und herunterladen wie der Betreiber, dann aus der Datei wiederherstellen.
if [ "${E2E:-}" = 1 ]; then
  file=$PWD/test-results/sicherung.tar
  [ -s "$file" ] || fail "Die Oberfläche hat keine Sicherung heruntergeladen"
  restore_file() {
    printf '%s\n' "$1" | docker compose run --rm -T -v "$file:/sicherung.tar:ro" backup restore-file
  }
  query "update auth.accounts set operator_name = 'Verändert' where operator_name = 'Test Chef'" >/dev/null
  restore_file falsch >/dev/null && fail "Die Sicherung öffnet sich mit falschem Passwort"
  [ "$(query "select count(*) from auth.accounts where operator_name = 'Verändert'")" = 1 ] ||
    fail "Ein falsches Passwort hat Daten verändert"
  docker compose exec -T app sh -c 'rm -rf /data/files/*'
  docker compose stop --timeout 5 app
  restore_file 'Sicherung für später 7' || fail "Wiederherstellung aus der Datei"
  docker compose up -d --wait
  wait_for_health 200
  [ "$(query "select count(*) from auth.accounts where operator_name = 'Test Chef'")" = 1 ] || fail "Daten fehlen"
  [ "$(query 'select count(*) from files')" = "$(file_count)" ] ||
    fail "Dateien fehlen"
  echo "ok: von Hand gesichert und aus der Datei wiederhergestellt"
fi

files_before=$(file_count)
as_nas 0:0 "chgrp $nas_group /server && chmod 2750 /server && chown $nas_group:$nas_group /nas"
# Der Dienst sichert beim ersten Start sofort. Ein Aufruf von Hand kommt ihm dabei nicht in die Quere.
docker compose --profile backup up -d --wait backup || fail "Der Dienst sichert nicht gleich beim Start"
backup now || fail "Sicherung"
backup healthy || fail "Sicherung meldet sich nicht als frisch"
query "alter table users disable trigger all; delete from auth.password_links; delete from auth.sessions;
  delete from auth.accounts; update users set name = 'Zerstört'" >/dev/null
docker compose exec -T app sh -c 'rm -rf /data/files/*'
docker compose rm -sf backup
as_nas $nas_group:$nas_group 'cp -r /server/. /nas/' || fail "Das NAS darf die Sicherung nicht lesen"
as_nas $nas_group:$nas_group 'touch /server/fremd' 2>/dev/null && fail "Das NAS darf in die Sicherung schreiben"
as_nas 0:0 'rm -rf /server/* && cp -r /nas/. /server/'
docker compose stop --timeout 5 app
backup restore || fail "Wiederherstellung"
docker compose up -d --wait
wait_for_health 200
[ "$(query "select count(*) from auth.accounts where operator_name = 'Test Chef'")" = 1 ] || fail "Daten nicht wiederhergestellt"
[ "$(file_count)" = "$files_before" ] || fail "Dateien nicht wiederhergestellt"
curl -fsL "$url/" | grep -q Anmelden || fail "Anwendung läuft nach der Wiederherstellung nicht"
echo "ok: gesichert, aufs NAS geholt, zerstört, von dort wiederhergestellt"

# Der ganze Server ist weg: nur die Kopie auf dem NAS und die beiden Schlüssel sind noch da.
docker compose --profile backup down -v --timeout 5
docker compose run --rm migrate
as_nas 0:0 'cp -r /nas/. /server/'
backup restore || fail "Wiederherstellung auf einem neuen Server"
docker compose up -d --wait
wait_for_health 200
[ "$(query "select count(*) from auth.accounts where operator_name = 'Test Chef'")" = 1 ] || fail "Daten fehlen auf dem neuen Server"
[ "$(file_count)" = "$files_before" ] || fail "Dateien fehlen auf dem neuen Server"
echo "ok: auf einem neuen Server wiederhergestellt"

docker compose stop --timeout 5 db
wait_for_health 503
docker compose start db
wait_for_health 200
echo "ok: fängt sich nach einem Ausfall der Datenbank"

accounts=$(query 'select count(*) from auth.accounts')
docker compose down --timeout 5
docker compose up -d --wait
[ "$accounts" -gt 0 ] && [ "$(query 'select count(*) from auth.accounts')" = "$accounts" ] || fail "Daten nach dem Neustart verloren"
echo "ok: Daten überstehen den Neustart"

# Dasselbe hinter einem fremden Proxy in Docker. Ein Container namens "db" in dessen Netz darf nicht stören.
docker compose stop --timeout 5 web
docker compose rm -f web
docker network create crewstage-smoke-proxy >/dev/null
docker run -d --name crewstage-smoke-other --network crewstage-smoke-proxy --network-alias db nginx:alpine >/dev/null
export COMPOSE_FILE="${COMPOSE_FILE:-compose.yaml}:compose.npm.yaml" PROXY_NETWORK=crewstage-smoke-proxy
docker compose up -d --wait
[ -z "$(docker compose ps -q web)" ] || fail "Der eigene Webserver läuft trotz Proxy"
docker exec crewstage-smoke-other wget -q -O - http://crewstage:3000/api/health >/dev/null || fail "Für den Proxy nicht erreichbar"
echo "ok: läuft hinter einem fremden Proxy"
