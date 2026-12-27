#!/bin/sh
# Sicherung von Datenbank und Dateien mit restic: verschlüsselt, platzsparend, außerhalb des Servers.
#
#   backup nightly   jede Nacht um 3 Uhr sichern (Normalbetrieb)
#   backup now       sofort sichern und die Wiederherstellung proben
#   backup restore   Datenbank und Dateien durch die letzte Sicherung ersetzen
#   backup healthy   0, wenn die letzte Sicherung höchstens 26 Stunden alt ist
set -eu

database=crewstage
files=/data/files
last_success=/state/last-success
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

log() {
  echo "$(date '+%Y-%m-%d %H:%M:%S') $1"
}

require_settings() {
  if [ -z "${RESTIC_REPOSITORY:-}" ] || [ -z "${RESTIC_PASSWORD:-}" ]; then
    log "BACKUP_REPOSITORY und BACKUP_PASSWORD fehlen in der .env."
    exit 1
  fi
}

save() {
  restic cat config >/dev/null 2>&1 || restic init
  pg_dump --format=custom --file="$work/database.dump" "$database"
  restic backup --quiet --host crewstage --tag crewstage "$work/database.dump" "$files"
  rehearse
  restic forget --quiet --host crewstage --group-by host --prune \
    --keep-daily 7 --keep-weekly 5 --keep-monthly 12
  date +%s >"$last_success"
  log "Gesichert, Wiederherstellung geprobt."
}

fetch_latest() {
  restic restore latest --quiet --host crewstage --target "$work/restored"
  dump=$(find "$work/restored" -name database.dump)
}

# Eine Sicherung zählt erst, wenn sie sich zurückspielen lässt: in eine zweite Datenbank, mit Vergleich.
rehearse() {
  fetch_latest
  probe=${database}_restore_probe
  dropdb --if-exists --force "$probe"
  createdb "$probe"
  pg_restore --exit-on-error --dbname="$probe" "$dump"
  missing=$(psql -d "$probe" -Atc "select company_id || '/' || id from files" |
    while read -r file; do
      [ -f "$work/restored$files/$file" ] || echo "$file"
    done)
  users=$(psql -d "$probe" -Atc 'select count(*) from users')
  dropdb --force "$probe"
  rm -rf "$work/restored"
  if [ "$users" -eq 0 ]; then
    log "In der Sicherung stehen keine Nutzer."
    exit 1
  fi
  # Zwischen Datenbank und Dateien vergeht ein Moment, in dem jemand eine Datei löschen kann.
  [ -z "$missing" ] || log "Hinweis, in der Sicherung fehlen Dateien: $missing"
}

restore() {
  fetch_latest
  dropdb --if-exists --force "$database"
  createdb --owner=crewstage_owner "$database"
  pg_restore --exit-on-error --dbname="$database" "$dump"
  find "$files" -mindepth 1 -delete
  cp -a "$work/restored$files/." "$files/"
  log "Wiederhergestellt. Jetzt docker compose up -d ausführen."
}

nightly() {
  while true; do
    # Sekunden bis zur nächsten vollen Stunde drei, Ortszeit.
    seconds_today=$(($(date +%-H) * 3600 + $(date +%-M) * 60 + $(date +%-S)))
    wait_seconds=$(((3 * 3600 - seconds_today + 86400) % 86400))
    [ "$wait_seconds" -gt 0 ] || wait_seconds=86400
    log "Nächste Sicherung in $((wait_seconds / 60)) Minuten."
    sleep "$wait_seconds" &
    wait $!
    # Eigener Prozess, damit ein Fehler in dieser Nacht die nächste nicht verhindert.
    "$0" now || log "FEHLER: Die Sicherung ist fehlgeschlagen."
  done
}

case "${1:-}" in
  nightly)
    require_settings
    trap 'exit 0' TERM INT
    nightly
    ;;
  now)
    require_settings
    save
    ;;
  restore)
    require_settings
    restore
    ;;
  healthy)
    [ -f "$last_success" ] && [ $(($(date +%s) - $(cat "$last_success"))) -lt 93600 ]
    ;;
  *)
    echo "Aufruf: backup nightly | now | restore | healthy"
    exit 2
    ;;
esac
