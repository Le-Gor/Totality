# Totality headless server: the web UI, without the Electron desktop shell.
# docker build -t totality . && docker run -p 9470:9470 -e TOTALITY_PIN=123456 -v totality-data:/data totality
# See docs/docker.md.

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
# No Electron binary and no electron-rebuild (postinstall): the server runs on plain Node
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npx vite build && npx vite build --config vite.server.config.ts

FROM build AS prod-deps
# Runtime deps only, with better-sqlite3 compiled for this Node
RUN npm prune --omit=dev --ignore-scripts && npm rebuild better-sqlite3

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production TOTALITY_DATA_DIR=/data TOTALITY_PORT=9470
COPY --from=build /app/package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 9470
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "require('http').get('http://127.0.0.1:'+process.env.TOTALITY_PORT+'/',r=>process.exit(r.statusCode<400?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "dist-server/main/index.cjs"]
