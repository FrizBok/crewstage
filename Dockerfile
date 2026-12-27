FROM node:26-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Bereitet die Datenbank vor und beendet sich danach. Enthält auch die Verwaltungsbefehle.
FROM base AS migrate
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Die großen Pakete der Oberfläche werden hier nicht gebraucht.
RUN npm ci --omit=dev \
  && rm -rf node_modules/next node_modules/@next node_modules/@img node_modules/sharp \
  && npm cache clean --force
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY src/db ./src/db
COPY src/server ./src/server
COPY src/components/roles.ts ./src/components/roles.ts
USER node
CMD ["node", "scripts/migrate.ts"]

FROM restic/restic:0.20.0 AS restic

FROM postgres:18-alpine AS backup
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY deploy/backup.sh /usr/local/bin/backup
# Beim Start sichert der Dienst sofort, wenn es nötig ist. So lange wartet "docker compose up --wait".
HEALTHCHECK --interval=1m --start-period=10m CMD ["backup", "healthy"]
ENTRYPOINT ["backup"]
CMD ["nightly"]

FROM base AS app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
RUN mkdir -p /data/files && chown node:node /data/files
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=6s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
