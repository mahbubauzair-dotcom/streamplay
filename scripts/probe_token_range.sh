#!/bin/bash
# Probe token server Range support cleanly
# Credentials are NEVER hardcoded — pass a full sample VOD URL as env:
#   ZEO_TOKEN_BASE="http://host:80/movie/<user>/<pass>/<id>.mp4" bash scripts/probe_token_range.sh
BASE="${ZEO_TOKEN_BASE:-}"
if [[ -z "$BASE" ]]; then
  echo "ERROR: ZEO_TOKEN_BASE env var required (sample /movie/<user>/<pass>/<id>.mp4 URL)."
  echo "       Build it from .env.local values at runtime — do not commit credentials."
  exit 1
fi
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"

echo "=== 1. capture redirect Location ==="
LOC=$(curl -sS -m 20 -A "$UA" -o /dev/null -w "%{redirect_url}" "$BASE")
echo "LOC: ${LOC:0:120}..."

echo "=== 2. GET token URL with Range bytes=0-1023 ==="
curl -sS -m 30 -A "$UA" -r 0-1023 -o /tmp/r1.bin -w "code:%{http_code} size:%{size_download} ct:%{content_type}\n" "$LOC" -D /tmp/h1.txt
grep -i -E "^(HTTP|content-range|accept-ranges|content-length|content-type)" /tmp/h1.txt

echo "=== 3. GET token URL with Range bytes=1000000-1001023 ==="
curl -sS -m 30 -A "$UA" -r 1000000-1001023 -o /tmp/r2.bin -w "code:%{http_code} size:%{size_download}\n" "$LOC" -D /tmp/h2.txt
grep -i -E "^(HTTP|content-range|accept-ranges|content-length)" /tmp/h2.txt

echo "=== 4. GET token URL with open-ended Range bytes=0- ==="
curl -sS -m 15 -A "$UA" -r 0- -o /dev/null -w "code:%{http_code} downloaded:%{size_download}\n" "$LOC" -D /tmp/h3.txt
grep -i -E "^(HTTP|content-range|accept-ranges|content-length)" /tmp/h3.txt
