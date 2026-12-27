#!/bin/sh
# Schaltet auf dem Server die nächtliche Sicherung ein und lässt ein NAS sie abholen. Als root aufrufen:
#
#   scripts/nas-backup.sh                       Sicherung einschalten
#   scripts/nas-backup.sh 'ssh-ed25519 AAAA…'   dazu das NAS zulassen, den Schlüssel zeigt nas-pull.sh
#
# Das NAS darf mit seinem Schlüssel nur diesen einen Ordner lesen, sonst nichts auf dem Server.
set -eu
cd "$(dirname "$0")/.."

user=crewstage-nas
home=/var/lib/$user
folder=/var/backups/crewstage

fail() {
  echo "FEHLER: $1" >&2
  exit 1
}

setting() {
  sed -n "s/^$1=//p" .env | tail -n 1
}

set_setting() {
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '\n%s=%s\n' "$1" "$2" >>.env
  fi
}

[ "$(id -u)" = 0 ] || fail "Bitte als root aufrufen."
[ -f .env ] || fail "Die Datei .env fehlt. Leg sie mit scripts/init-env.sh an."
[ -n "$(setting BACKUP_PASSWORD)" ] || fail "BACKUP_PASSWORD fehlt in der .env."
[ -z "$(setting BACKUP_REPOSITORY)" ] || fail "BACKUP_REPOSITORY zeigt schon auf einen anderen Speicher."

key=${1:-}
if [ -n "$key" ]; then
  printf '%s\n' "$key" | grep -qE '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp256) [A-Za-z0-9+/=]+( [^"]*)?$' &&
    [ "$(printf '%s\n' "$key" | wc -l)" -eq 1 ] ||
    fail "Das ist kein öffentlicher Schlüssel. Er beginnt mit ssh-ed25519 und steht in Anführungszeichen."
fi

id "$user" >/dev/null 2>&1 || useradd --system --user-group --create-home --home-dir "$home" --shell /bin/sh "$user"
install -d -o root -g "$user" -m 2750 "$folder"

set_setting BACKUP_DIR "$folder"
profiles=$(setting COMPOSE_PROFILES)
case ",$profiles," in
  *,backup,*) ;;
  *) set_setting COMPOSE_PROFILES "${profiles:+$profiles,}backup" ;;
esac
echo "Die Sicherung ist eingeschaltet und liegt in $folder."

if [ -n "$key" ]; then
  command -v rsync >/dev/null || { apt-get update -q && apt-get install -y -q rsync; } || fail "Bitte rsync installieren."
  # Gehört zu rsync, liegt bei älteren Fassungen aber nur bei der Dokumentation.
  if ! rrsync=$(command -v rrsync); then
    rrsync=/usr/local/bin/rrsync
    documentation=/usr/share/doc/rsync/scripts/rrsync
    if [ -f "$documentation" ]; then
      install -m 755 "$documentation" "$rrsync"
    elif [ -f "$documentation.gz" ]; then
      gzip -dc "$documentation.gz" >"$rrsync"
      chmod 755 "$rrsync"
    else
      fail "Das Programm rrsync fehlt."
    fi
  fi
  install -d -o root -g root -m 755 "$home/.ssh"
  printf 'restrict,command="%s -ro %s" %s\n' "$rrsync" "$folder" "$key" >"$home/.ssh/authorized_keys"
  chmod 644 "$home/.ssh/authorized_keys"
  echo "Das NAS darf die Sicherung jetzt abholen."
fi
