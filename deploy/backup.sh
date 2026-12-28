#!/bin/sh
# Sicherung von Datenbank und Dateien mit restic: verschlüsselt und platzsparend. Der Ort ist ein Ordner,
# den ein NAS abholt, oder ein S3-kompatibler Speicher.
#
#   backup nightly   jede Nacht um 3 Uhr sichern, und gleich, wenn die letzte zu alt ist (Normalbetrieb)
#   backup now       sofort sichern und die Wiederherstellung proben
#   backup restore   Datenbank und Dateien durch die letzte Sicherung ersetzen
#   backup restore-file   dasselbe aus einer Datei, die der Betreiber in CrewStage heruntergeladen hat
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

# Ein Aufruf von Hand wartet, bis die nächtliche Sicherung fertig ist, und umgekehrt.
one_at_a_time() {
  exec 9>/state/lock
  flock 9
}

save() {
  # Eine leere Datenbank, etwa auf einem neuen Server, darf nie zur letzten Sicherung werden.
  if [ "$(psql -d "$database" -Atc 'select count(*) from auth.accounts')" -eq 0 ]; then
    log "Es gibt noch keinen Zugang, also nichts zu sichern."
    exit 1
  fi
  restic cat config >/dev/null 2>&1 || restic init
  # Ohne eigene Kompression erkennt restic, was sich seit gestern nicht geändert hat, und packt selbst.
  pg_dump --format=custom --compress=none --file="$work/database.dump" "$database"
  restic backup --quiet --host crewstage --tag crewstage "$work/database.dump" "$files"
  rehearse
  restic forget --quiet --host crewstage --group-by host --prune \
    --keep-daily 7 --keep-weekly 5 --keep-monthly 12
  share
  date +%s >"$last_success"
  log "Gesichert, Wiederherstellung geprobt."
}

# Gehört der Ordner einer eigenen Gruppe, darf sie lesen, was darin liegt. So holt das NAS die Sicherungen ab.
share() {
  [ -d "$RESTIC_REPOSITORY" ] || return 0
  group=$(stat -c %g "$RESTIC_REPOSITORY")
  [ "$group" -ne 0 ] || return 0
  chgrp -R "$group" "$RESTIC_REPOSITORY"
  chmod -R g+rX "$RESTIC_REPOSITORY"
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
  dropdb --force "$probe"
  rm -rf "$work/restored"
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

# Die Datei liegt als /sicherung.tar im Container, das Passwort kommt von der Tastatur.
open_file() {
  [ -f /sicherung.tar ] || {
    log "Die Datei fehlt. Der Aufruf steht in der README."
    exit 1
  }
  printf 'Passwort der Sicherung: '
  stty -echo 2>/dev/null || true
  read -r RESTIC_PASSWORD
  stty echo 2>/dev/null || true
  echo
  tar -xf /sicherung.tar -C "$work"
  export RESTIC_PASSWORD RESTIC_REPOSITORY="$work/repository"
  restic cat config >/dev/null 2>&1 || {
    log "Das Passwort ist falsch oder die Datei beschädigt. Es wurde nichts geändert."
    exit 1
  }
}

healthy() {
  [ -f "$last_success" ] && [ $(($(date +%s) - $(cat "$last_success"))) -lt 93600 ]
}

# Eigener Prozess, damit ein Fehler in dieser Nacht die nächste Sicherung nicht verhindert.
try_now() {
  "$0" now || log "FEHLER: Die Sicherung ist fehlgeschlagen."
}

nightly() {
  healthy || try_now
  while true; do
    # Sekunden bis zur nächsten vollen Stunde drei, Ortszeit.
    seconds_today=$(($(date +%-H) * 3600 + $(date +%-M) * 60 + $(date +%-S)))
    wait_seconds=$(((3 * 3600 - seconds_today + 86400) % 86400))
    [ "$wait_seconds" -gt 0 ] || wait_seconds=86400
    log "Nächste Sicherung in $((wait_seconds / 60)) Minuten."
    sleep "$wait_seconds" &
    wait $!
    try_now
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
    one_at_a_time
    save
    ;;
  restore)
    require_settings
    one_at_a_time
    restore
    ;;
  restore-file)
    one_at_a_time
    open_file
    restore
    ;;
  healthy)
    healthy
    ;;
  *)
    echo "Aufruf: backup nightly | now | restore | restore-file | healthy"
    exit 2
    ;;
esac
