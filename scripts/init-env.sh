#!/bin/sh
# Erzeugt .env mit zufälligen Passwörtern. Eine vorhandene .env bleibt unangetastet.
set -eu
cd "$(dirname "$0")/.."

if [ -e .env ]; then
  echo ".env gibt es schon, nichts geändert."
  exit 0
fi

secret() {
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

umask 077
sed -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(secret)/" \
  -e "s/^DB_OWNER_PASSWORD=.*/DB_OWNER_PASSWORD=$(secret)/" \
  -e "s/^DB_APP_PASSWORD=.*/DB_APP_PASSWORD=$(secret)/" \
  .env.example >.env
echo ".env angelegt."
