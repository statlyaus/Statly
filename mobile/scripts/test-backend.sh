#!/usr/bin/env bash
# Runs the real Statly server on made-up data for the app's native tests: site on :3000, sockets on
# :3002, Firebase emulators on :9099 and :8080. Needs an empty local PostgreSQL in DATABASE_URL and
# Redis on :6379. Used by .github/workflows/mobile.yml; stays up until its processes are stopped.
set -euo pipefail
cd "$(dirname "$0")/../.."

if [[ ! "${DATABASE_URL:-}" =~ @(localhost|127\.0\.0\.1): ]]; then
  echo "test-backend: DATABASE_URL must be a local, disposable database" >&2
  exit 1
fi

logs="${STATLY_TEST_LOGS:-$(mktemp -d)}"
project=statly-4cbed
export DIRECT_DATABASE_URL="$DATABASE_URL" REDIS_URL=redis://127.0.0.1:6379
export GOOGLE_CLOUD_PROJECT=$project GCLOUD_PROJECT=$project NEXT_PUBLIC_FIREBASE_PROJECT_ID=$project
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export NEXT_PUBLIC_USE_EMULATORS=true NEXT_PUBLIC_FIREBASE_API_KEY=local-app-tests
export NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$project.firebaseapp.com
export NEXT_PUBLIC_FIREBASE_APP_ID=1:000000000000:web:local
export SOCKET_PORT=3002 NEXT_PUBLIC_SOCKET_URL=http://localhost:3002 APP_BASE_URL=http://localhost:3000
export SENTRY_DISABLED=true NEXT_PUBLIC_SENTRY_DISABLED=true STATLY_ENABLE_DEV_TOOLS=true

wait_for() {
  for _ in $(seq 1 120); do
    if curl --silent --output /dev/null "$1"; then return 0; fi
    sleep 1
  done
  echo "test-backend: nothing answered at $1" >&2
  tail -n 40 "$logs"/*.log >&2
  exit 1
}

npx --yes --package=firebase-tools@15.25.0 firebase emulators:start --only auth,firestore \
  --project "$project" >"$logs/firebase.log" 2>&1 &
npx prisma generate >"$logs/prisma.log"
npx prisma migrate deploy >>"$logs/prisma.log"
wait_for http://127.0.0.1:9099
wait_for http://127.0.0.1:8080
npm run --silent dev:seed:local
npm run --silent dev:seed:players
npm run --silent dev:seed:in-season

npx next dev --turbopack -p 3000 >"$logs/site.log" 2>&1 &
npx tsx src/server/socketioServer.ts >"$logs/socket.log" 2>&1 &
wait_for http://localhost:3000/api/ping
# The development server compiles a route when it is first asked for, which can take longer than the
# app waits. Asking for them here, signed out, gets that done before the walk-through.
league=http://localhost:3000/api/leagues/local-in-season-league
for route in http://localhost:3000/api/{dashboard/home,account,notifications} \
  "$league"/{lineups/next,matchups,player-pool,standings,social/{summary,conversations}}; do
  curl --silent --output /dev/null "$route"
done
echo "test-backend: ready, logs in $logs"
