#!/usr/bin/env bash
# Platform-style dev runner (restored after sandbox rebuild).
# Keeps `bun run dev` alive on port 3000 for the preview panel.
cd "$(dirname "$0")/.." || exit 1
mkdir -p .zscripts
export DATABASE_URL="${DATABASE_URL:-file:$PWD/db/custom.db}"
while true; do
  bun run dev >> .zscripts/dev.log 2>&1
  code=$?
  echo "[$(date '+%F %T')] dev server exited (code=$code) - restarting in 2s" >> .zscripts/dev.log
  sleep 2
done
