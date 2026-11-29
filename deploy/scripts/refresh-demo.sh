#!/usr/bin/env bash
# Regenerate the simulated year of demo activity on the production VPS so it ends now - the
# production counterpart of `pnpm demo:refresh` (scripts/demo/refresh-demo-data.mjs). Run it
# the day before a demo: open loans then fall due over the coming weeks.
#
#   refresh-demo.sh --yes [--skip-catalog] [extra refresh-demo-data.mjs args, e.g. --customers 600]
#
# It takes a quiesced backup first, applies the catalog seed (307 titles, idempotent) unless
# --skip-catalog, then replaces only the simulation's own SIM- / DEMO-REB rows. SIMULATED DATA:
# this site's database holds the demo dataset by the owner's choice.
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[[ "${1:-}" == "--yes" ]] || die "refusing without --yes (replaces the simulated demo activity)"
shift
SKIP_CATALOG=false
if [[ "${1:-}" == "--skip-catalog" ]]; then SKIP_CATALOG=true; shift; fi
cd "$APP_DIR"
[[ -f "$RELEASE_ENV" ]] || die "deploy a release first"
for f in scripts/demo/refresh-demo-data.mjs scripts/demo/seed-org-structure.mjs scripts/demo/rebalancing-demo.mjs \
         scripts/seed-catalog-enrichment.mjs scripts/close-removed-title-loans.mjs data; do
  [[ -e "$f" ]] || die "$f missing (it ships with the deploy bundle)"
done

"$APP_DIR/deploy/scripts/backup.sh" --label "prerefresh" --quiesce
# (backup.sh --quiesce stops the app services while it dumps and waits for them healthy on exit)

# The .mjs helpers drive `docker compose` and need Node >= 20.11: run them in a throwaway
# docker-cli container pointed at this project (same as seed-demo.sh).
node_helper() {
  docker run --rm -i \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$APP_DIR:$APP_DIR" -w "$APP_DIR" \
    -e COMPOSE_PROJECT_NAME=smartbook \
    -e COMPOSE_FILE="$APP_DIR/compose.prod.yml" \
    -e COMPOSE_ENV_FILES="$APP_DIR/.env,$RELEASE_ENV" \
    -e GATEWAY_URL="${GATEWAY_URL:-https://api.smartbook.io.vn}" \
    -e DEMO_ADMIN_USER="${DEMO_ADMIN_USER:-hung}" \
    docker:27-cli sh -c 'apk add --no-cache --quiet nodejs >/dev/null && node "$@"' node "$@"
}

if [[ "$SKIP_CATALOG" == false ]]; then
  log "catalog: enrichment, base fix and expansion (idempotent)"
  node_helper scripts/seed-catalog-enrichment.mjs
fi
log "simulated year of activity"
node_helper scripts/demo/refresh-demo-data.mjs --prod --i-have-a-backup "$@"
log "demo data refreshed - clear the demo accounts' chat history before presenting"
