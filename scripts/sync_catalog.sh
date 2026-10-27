#!/usr/bin/env bash
# Daily IPTV → StreamPlay catalog sync (movies / web series / dramas).
#
# Pipeline:
#   1. fetch the provider's m3u_plus playlist      (XTREAM_* env credentials)
#   2. rebuild data/zeo/zeo.db from it             (scripts/build_zeo_db.py)
#   3. sanity-check against catastrophic shrinkage (partial provider outage guard)
#   4. repackage to data/zeo/zeo.db.gz
#   5. with "commit" arg: git commit + push (Vercel auto-deploys the fresh
#      catalog), then optionally POST the Vercel deploy hook (belt & braces)
#
# Credentials come ONLY from env — never hardcoded, never committed:
#   XTREAM_HOST, XTREAM_USER, XTREAM_PASS        (required)
#   VERCEL_DEPLOY_HOOK                           (optional, triggers redeploy)
#
# Usage:
#   bash scripts/sync_catalog.sh           # fetch + build + sanity, no git
#   bash scripts/sync_catalog.sh commit    # also commit + push when changed
set -euo pipefail
cd "$(dirname "$0")/.."

DB="data/zeo/zeo.db"
GZ="data/zeo/zeo.db.gz"
PLAYLIST="data/zeo/playlist_plus.m3u"
MODE="${1:-}"

echo "==> 1/4 Fetch provider playlist"
bash scripts/fetch_playlist.sh "$PLAYLIST"

echo "==> 2/4 Rebuild VOD database (movies / series / episodes)"
python3 scripts/build_zeo_db.py | tee /tmp/zeo-build.log

echo "==> 3/4 Sanity checks (guard against partial provider outages)"
python3 - "$DB" <<'PY'
import sqlite3, sys
db = sqlite3.connect(sys.argv[1])
meta = dict(db.execute("SELECT k, v FROM meta").fetchall())
# floors sized to ~80% of the Oct-2026 baseline (movies 143k / series 8.9k /
# episodes 387k) — a build far below these means the provider returned a
# partial playlist and syncing it would gut the public catalogue.
floors = {"movies": 100000, "series": 6000, "episodes": 250000}
for k, floor in floors.items():
    v = int(meta.get(k, 0))
    if v < floor:
        sys.exit(
            f"SANITY FAIL: {k}={v} is below the floor {floor} — the provider "
            f"playlist looks partial. NOT shipping this build (previous catalog kept)."
        )
print("sanity ok:", {k: int(meta.get(k, 0)) for k in floors})
PY

# The playlist embeds credentialed stream URLs — never leave it behind and
# never commit it (it is also gitignored).
rm -f "$PLAYLIST"

echo "==> 4/4 Repackage"
gzip -9 -kf "$DB"
ls -la "$GZ"

if [[ "$MODE" == "commit" ]]; then
  if git diff --quiet -- "$GZ"; then
    echo "Catalog unchanged since last sync — nothing to commit."
  else
    git add "$GZ"
    git -c user.name="streamplay-sync" -c user.email="sync@streamplay.local" \
      commit -m "chore(sync): daily IPTV catalog sync $(date -u +%F)"
    git push origin HEAD
    echo "Pushed — Vercel auto-deploy triggered."
  fi
  if [[ -n "${VERCEL_DEPLOY_HOOK:-}" ]]; then
    # Backup trigger: fires a fresh Vercel build even if the Git integration
    # ever misses the bot push. Hook URL is a Vercel secret, never logged.
    if curl -fsS -X POST "$VERCEL_DEPLOY_HOOK" > /dev/null; then
      echo "Vercel deploy hook triggered."
    else
      echo "WARN: deploy hook POST failed (push-based deploy should still be running)" >&2
    fi
  fi
fi

echo "DONE: catalog sync complete."
