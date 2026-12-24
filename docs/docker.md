# Running Totality as a server (Docker)

The image runs Totality headless on plain Node: no Electron, no window. You use it
through the built-in web UI (the same interface as the desktop app) from any browser,
including the mobile PWA.

## Quick start

```yaml
# docker-compose.yml
services:
  totality:
    build: .                     # a checkout of this repository
    container_name: totality
    environment:
      - TOTALITY_PIN=change-me   # web login PIN
      - TZ=Europe/Madrid
    volumes:
      - ./data:/data             # database, logs, artwork cache, secret.key
    ports:
      - "9470:9470"
    restart: unless-stopped
```

Open `http://<host>:9470`, log in with the PIN, then add your sources (Plex sign-in,
Jellyfin/Emby URL and key) and the TMDB API key under Settings → Services.

The container runs as uid 1000 (`node`), so `./data` must be writable by uid 1000.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `TOTALITY_PIN` | – | Web login PIN. Required on first start; it overwrites the stored PIN on every start |
| `TOTALITY_PORT` | `9470` | Listen port |
| `TOTALITY_HTTPS` | `false` | `true` serves the built-in self-signed HTTPS. Keep `false` behind a reverse proxy (the healthcheck assumes HTTP) |
| `TOTALITY_DATA_DIR` | `/data` | Where everything is stored |
| `TOTALITY_SECRET_KEY` | – | Key used to encrypt stored credentials (Plex token, API keys). If unset, a random key is generated once into `/data/secret.key` |

## Reverse proxy

Plain HTTP on the container plus TLS at the proxy works out of the box; WebSockets
must be passed through (most proxies do this by default). Caddy:

```
totality.example.com {
    reverse_proxy totality:9470
}
```

The release calendar is also a page of its own at `/calendar` (same PIN login). To give it its own site,
send `/` there; the full app stays reachable at `/app`, where calendar entries in your library open:

```
calendar.example.com {
    redir / /calendar
    reverse_proxy totality:9470
}
```

## Differences from the desktop app

- **Settings managed by the environment**: PIN, port and HTTPS. The Web Access panel in Settings doesn't apply.
- **Settable from the web UI in server mode only**: the TMDB API key, MusicBrainz token and Plex token.
  They are never sent back to the browser: a stored key shows as "Key saved" with an empty field.
- **Not available**: local folder, Kodi-local and MediaMonkey sources (they need a native
  folder/file picker), database import/export, log export, auto-update (pull a new image instead).
- **Credentials** are encrypted with AES-256-GCM instead of the OS keychain. With the
  generated key, anyone who can read `/data` can decrypt them, so protect that folder
  (or pass `TOTALITY_SECRET_KEY` from a secret store).
- **Login rate-limiting** is per client IP. Behind a reverse proxy every client has the
  proxy's IP, so five wrong PINs lock out everyone for a minute (longer when repeated).

## Building and developing

```bash
docker build -t totality .                              # image
npx vite build && npx vite build --config vite.server.config.ts
TOTALITY_PIN=1234 TOTALITY_DATA_DIR=./data node dist-server/main/index.cjs
```

The server entry point is `src/server/main.ts`. `src/server/electron-shim.ts` stands in
for the `electron` and `electron-updater` modules in the server build, so the
main-process code is shared unchanged with the desktop app.
