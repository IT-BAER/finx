#!/bin/bash
set -e

# Ensure PATH includes common binary locations (systemd services may have minimal PATH)
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"

# FinX Self-Hosted — Auto-Update Script
# Called by services/autoUpdate.js when a new release tag is detected.
# Usage: ./scripts/update.sh <tag>
#
# Environment:
#   UPDATE_TAG  — the release tag to update to (also passed as $1)
#   FINX_USER   — OS user that owns the app (default: finx)
#   FINX_SERVICE — systemd service name (default: finx)

TAG="${1:-$UPDATE_TAG}"
if [ -z "$TAG" ]; then
  echo "ERROR: No tag specified"
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MAINTENANCE_FLAG="$ROOT/.maintenance"
FINX_USER="${FINX_USER:-finx}"
FINX_SERVICE="${FINX_SERVICE:-finx}"
LOG_PREFIX="[update]"

log() { echo "$LOG_PREFIX $*"; }
fail() { echo "$LOG_PREFIX ERROR: $*" >&2; rm -f "$MAINTENANCE_FLAG"; exit 1; }

# ── 1. Enable maintenance mode ──────────────────────────────────────────────
log "Enabling maintenance mode..."
echo "$TAG" > "$MAINTENANCE_FLAG"
sleep 2

# ── 2. Fetch and checkout the release tag ────────────────────────────────────
log "Fetching tags from origin..."
cd "$ROOT"

git fetch --tags --force 2>&1 || fail "git fetch failed"

log "Cleaning working tree..."
git stash --include-untracked 2>&1 || true
git checkout -- . 2>&1 || true

log "Checking out tag $TAG..."
git reset --hard "$TAG" 2>&1 || fail "git reset --hard $TAG failed"

# ── 3. Install backend dependencies ─────────────────────────────────────────
log "Installing backend dependencies..."
npm ci --omit=dev 2>&1 || npm install --omit=dev 2>&1 || fail "npm install failed"

# ── 4. Build frontend (non-fatal — backend restart must not hinge on it) ─────
# A frontend build hiccup must NOT abort the update and leave new code on disk
# with the OLD process still running.
if [ -d "$ROOT/frontend" ]; then
  cd "$ROOT/frontend"
  # --include=dev is REQUIRED: this script inherits NODE_ENV=production, which
  # makes npm omit devDependencies — and the build tool (vite) is a devDep, so a
  # plain `npm ci` here yields "vite: not found".
  log "Installing frontend dependencies (incl. dev)..."
  if npm ci --include=dev 2>&1 || npm install --include=dev 2>&1; then
    log "Building frontend..."
    if ! npm run build 2>&1; then
      echo "$LOG_PREFIX WARNING: frontend build failed — continuing with backend update" >&2
    fi
  else
    echo "$LOG_PREFIX WARNING: frontend dependency install failed — skipping frontend build" >&2
  fi
  cd "$ROOT"
fi

# ── 5. Fix ownership (root only, non-fatal) ──────────────────────────────────
# As the app user, files git/npm just created are already ours, and a non-root
# chown of a root-owned file would abort the script before the restart.
if [ "$(id -u)" = "0" ] && id "$FINX_USER" &>/dev/null; then
  log "Fixing file ownership to $FINX_USER..."
  chown -R "$FINX_USER:$FINX_USER" "$ROOT" || echo "$LOG_PREFIX WARNING: chown failed — continuing" >&2
fi

# ── 6. Remove maintenance flag ──────────────────────────────────────────────
log "Removing maintenance flag..."
rm -f "$MAINTENANCE_FLAG"

# ── 7. Restart via systemd ──────────────────────────────────────────────────
log "Restarting $FINX_SERVICE via systemd..."
if [ "$(id -u)" -eq 0 ]; then
  systemctl restart "$FINX_SERVICE" 2>&1 || fail "systemctl restart failed"
else
  sudo systemctl restart "$FINX_SERVICE" 2>&1 || fail "systemctl restart failed (need sudo)"
fi

log "Update to $TAG completed successfully!"
