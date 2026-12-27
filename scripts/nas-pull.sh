#!/bin/sh
# Holt die verschlüsselten Sicherungen von CrewStage auf ein NAS. Läuft auf dem NAS, einmal am Tag:
#
#   sh nas-pull.sh crewstage.example.com [SSH-Port]
#
# Beim ersten Aufruf entsteht ein Schlüssel, der auf dem Server zugelassen werden muss. Alles liegt
# neben diesem Skript, die Sicherungen im Ordner "sicherung". Was einmal da ist, wird nie überschrieben
# oder gelöscht, auch wenn auf dem Server etwas verschwindet.
set -eu
umask 077
cd "$(dirname "$0")"

server=${1:?Aufruf: sh nas-pull.sh <Adresse des Servers> [SSH-Port]}
port=${2:-22}

if [ ! -f nas-key ]; then
  ssh-keygen -q -t ed25519 -N '' -C crewstage-nas -f nas-key
  echo "Führ jetzt auf dem Server im Ordner von CrewStage diesen Befehl aus und starte dieses Skript danach noch einmal:"
  echo
  echo "scripts/nas-backup.sh '$(cat nas-key.pub)'"
  exit 0
fi

# In freigegebenen Ordnern mancher NAS dürfen neue Dateien von allen gelesen werden. Damit nimmt ssh den Schlüssel nicht an.
chmod 600 nas-key

mkdir -p sicherung
# Sperren gelten nur auf dem Server. Der Name jeder Datei folgt aus ihrem Inhalt, geändert wird also nie eine.
rsync -rt --ignore-existing --exclude='/locks/*' \
  -e "ssh -i nas-key -p $port -o BatchMode=yes -o ConnectTimeout=30 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=known_hosts" \
  "crewstage-nas@$server:/" sicherung/ || {
  echo "FEHLER: Die Sicherung ließ sich nicht abholen."
  exit 1
}

if [ -z "$(find sicherung/snapshots -type f -mtime -2)" ]; then
  echo "FEHLER: Auf dem Server ist seit zwei Tagen keine neue Sicherung entstanden."
  exit 1
fi
echo "Abgeholt. Sicherungen auf dem NAS: $(find sicherung/snapshots -type f | wc -l), Platz: $(du -sh sicherung | cut -f1)"
