#!/bin/sh
# Startet den ganzen Docker-Aufbau getrennt von allem anderen, prüft ihn von außen und räumt ihn weg.
# Aufruf: sh tests/smoke.sh [weitere Optionen für "docker compose build"]
set -eu
cd "$(dirname "$0")/.."

export COMPOSE_PROJECT_NAME=crewstage-smoke
export SITE_ADDRESS=:80 HTTP_PORT=18080 HTTPS_PORT=18443
export POSTGRES_PASSWORD=smoke-admin DB_OWNER_PASSWORD="smoke'owner" DB_APP_PASSWORD=smoke-app
url=http://localhost:$HTTP_PORT

cleanup() {
  status=$?
  [ "$status" -eq 0 ] || docker compose logs --tail 40
  docker compose down --volumes --timeout 2 >/dev/null 2>&1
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

docker compose build "$@"
docker compose up -d --wait || fail "Der Aufbau startet nicht"

wait_for_health 200
curl -fs "$url/" | grep -q CrewStage || fail "Startseite fehlt"
echo "ok: läuft über den Webserver"

[ -z "$(docker compose port db 5432 2>/dev/null | grep -v ':0$')" ] || fail "Datenbank ist von außen erreichbar"
echo "ok: Datenbank ohne Anschluss nach außen"

docker compose exec -T app sh -c '[ "$(id -u)" != 0 ] && ! env | grep -qE "POSTGRES_PASSWORD|DB_OWNER"' ||
  fail "Die Anwendung läuft als root oder kennt zu viele Passwörter"
echo "ok: Anwendung ohne Sonderrechte"

docker compose run --rm migrate node scripts/create-company.ts \
  --firma "Probe GmbH" --chef "Test Chef" --email chef@example.com >/dev/null || fail "Firma anlegen"
docker compose run --rm migrate >/dev/null || fail "Zweite Migration"
echo "ok: Firma angelegt, Migration wiederholbar"

docker compose stop --timeout 5 db
wait_for_health 503
docker compose start db
wait_for_health 200
echo "ok: fängt sich nach einem Ausfall der Datenbank"

docker compose down --timeout 5
docker compose up -d --wait
companies=$(docker compose exec -T db psql -U postgres -d crewstage -Atc 'select count(*) from companies')
[ "$companies" = 1 ] || fail "Daten nach dem Neustart verloren"
echo "ok: Daten überstehen den Neustart"
