#!/bin/bash
# Puts a temporary public demo online from this computer, through a free Cloudflare quick tunnel.
# Always uses the local demo database, never the one in .env. Ctrl+C takes the demo offline.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${SHARE_PORT:-4390}"
DB="mongodb://127.0.0.1:27027/nextdrop_share?replicaSet=nd0&directConnection=true"
LOG="$(mktemp -d)/tunnel.log"
PIDS=()
cleanup() { trap - EXIT INT TERM; for p in ${PIDS[@]+"${PIDS[@]}"}; do kill "$p" 2>/dev/null || true; done; echo "The demo is offline."; }
trap cleanup EXIT
trap 'exit 0' INT TERM

command -v cloudflared >/dev/null || { echo "Install the tunnel tool first: brew install cloudflared"; exit 1; }
if nc -z localhost "$PORT" 2>/dev/null; then echo "Port $PORT is busy: is the demo already shared?"; exit 1; fi

if ! nc -z 127.0.0.1 27027 2>/dev/null; then
  echo "Starting the local database…"
  (cd server && MONGODB_URI= exec node --import tsx src/scripts/dev-db.ts) & PIDS+=($!)
  for _ in $(seq 60); do nc -z 127.0.0.1 27027 2>/dev/null && break; sleep 1; done
fi

echo "Opening the tunnel…"
cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" >"$LOG" 2>&1 & PIDS+=($!)
URL=""
for _ in $(seq 40); do URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | grep -v '//api\.' | head -1 || true)"; [ -n "$URL" ] && break; sleep 1; done
[ -n "$URL" ] || { echo "No public address received. Try again in a minute."; tail -5 "$LOG"; exit 1; }

export PUBLIC_APP_URL="$URL" MONGODB_URI="$DB" DEMO_MODE=true
echo "Building for $URL…"
npm run build >/dev/null
# The address and the keys change every time, so start from fresh demo data.
node -e "const m=require('mongoose');m.connect(process.env.MONGODB_URI).then(()=>m.connection.dropDatabase()).then(()=>m.disconnect())"
rand() { openssl rand -hex 32; }
(cd server && NODE_ENV=production ALLOW_DEMO_IN_PRODUCTION=true PORT="$PORT" JWT_SECRET="$(rand)" ENCRYPTION_KEY="$(rand)" WEBHOOK_SECRET="$(rand)" exec node dist/index.js) & SERVER=$!; PIDS+=("$SERVER")
for _ in $(seq 60); do curl -sf "http://localhost:$PORT/api/health" >/dev/null && break; sleep 1; done
# Keeps a Mac awake while the lid is open.
if command -v caffeinate >/dev/null; then caffeinate -i -w "$SERVER" & PIDS+=($!); fi

printf '\n  Your demo is online: %s\n  Keep this window open. Press Ctrl+C to take it offline.\n\n' "$URL"
if grep -q '^SUBSCRIPTION_PROVIDER=youcanpay' .env 2>/dev/null; then printf '  YouCan Pay test webhook address for this session:\n  %s/api/webhooks/youcanpay\n\n' "$URL"; fi
wait "$SERVER"
