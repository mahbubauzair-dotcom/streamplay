#!/usr/bin/env bash
# Fetch the m3u_plus playlist from the IPTV provider (Xtream panel).
#
# Credentials come ONLY from env — never hardcoded, never committed:
#   XTREAM_HOST  e.g. http://stream.playbeat.live:8880
#   XTREAM_USER  line username
#   XTREAM_PASS  line password
#
# Usage:
#   bash scripts/fetch_playlist.sh [output-path]
#   (default output: data/zeo/playlist_plus.m3u)
#
# Validation: retries 3x, requires a valid #EXTM3U header and a plausible
# size (the live playlist is ~200MB+ / 550k+ entries) before accepting.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${XTREAM_HOST:?XTREAM_HOST required (e.g. http://host:port)}"
: "${XTREAM_USER:?XTREAM_USER required}"
: "${XTREAM_PASS:?XTREAM_PASS required}"

OUT="${1:-data/zeo/playlist_plus.m3u}"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
# playlist URL — m3u_plus output includes logos + group-titles (builder needs them)
URL="${XTREAM_HOST%/}/get.php?username=${XTREAM_USER}&password=${XTREAM_PASS}&type=m3u_plus"
MIN_BYTES=1000000   # reject truncated/partial responses

mkdir -p "$(dirname "$OUT")"
tmp="$OUT.part"

for attempt in 1 2 3; do
  echo "==> fetch attempt ${attempt}/3 ..."
  if curl -fsSL --retry 2 --retry-delay 10 -m 1800 -A "$UA" -o "$tmp" "$URL"; then
    size=$(wc -c < "$tmp" | tr -d ' ')
    if [[ "$size" -lt "$MIN_BYTES" ]]; then
      echo "    playlist too small (${size} bytes) — provider likely errored; retrying"
      sleep 30; continue
    fi
    if ! head -c 16 "$tmp" | grep -q "#EXTM3U"; then
      echo "    response is not an m3u playlist (bad header) — retrying"
      sleep 30; continue
    fi
    mv "$tmp" "$OUT"
    entries=$(grep -c '^#EXTINF' "$OUT" || true)
    echo "OK: $OUT (${size} bytes, ${entries} EXTINF entries)"
    exit 0
  fi
  echo "    curl failed — retrying in 30s"
  sleep 30
done

echo "ERROR: playlist fetch failed after 3 attempts — provider down or credentials expired" >&2
rm -f "$tmp"
exit 1
