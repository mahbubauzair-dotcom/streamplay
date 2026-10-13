#!/usr/bin/env bash
# Route-level verification against a locally served production build.
# Usage: scripts/verify_routes.sh <origin>   (default http://localhost:3111)
set -u
ORIGIN="${1:-http://localhost:3111}"
SITE="https://stream.playbeatdigital.store"
pass=0; fail=0

check () { # $1 desc  $2 expected  $3 actual
  if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS  $1";
  else fail=$((fail+1)); echo "FAIL  $1  (expected: $2 | actual: $3)"; fi
}

contain () { # $1 desc $2 haystack $3 needle
  case "$2" in *"$3"*) pass=$((pass+1)); echo "PASS  $1";;
  *) fail=$((fail+1)); echo "FAIL  $1  (missing: $3)";; esac
}

notcontain () { # $1 desc $2 haystack $3 needle
  case "$2" in *"$3"*) fail=$((fail+1)); echo "FAIL  $1  (forbidden found: $3)";;
  *) pass=$((pass+1)); echo "PASS  $1";; esac
}

H=$(mktemp); B=$(mktemp)
fetch () { curl -s -o "$B" -D "$H" -w "%{http_code}" "$ORIGIN$1" 2>/dev/null; }

# --- homepage (SPA shell) ---
code=$(fetch "/")
check "GET / -> 200" "200" "$code"
HP=$(cat "$B")
contain "home: canonical / (Fix 1)" "$HP" 'rel="canonical" href="https://stream.playbeatdigital.store/"'
h1s=$(printf '%s' "$HP" | grep -o "<h1" | wc -l | tr -d ' ')
check "home: exactly 1 <h1> in initial HTML (Fix 2)" "1" "$h1s"
notcontain "home: no hash in canonical" "$HP" 'canonical="[^"]*#"'

# --- bare (non-slash) forms serve the same page; canonical consolidates ---
code=$(fetch "/movies")
check "GET /movies (bare) -> 200" "200" "$code"
contain "bare /movies: canonical consolidates to /movies/" "$(cat "$B")" "rel=\"canonical\" href=\"$SITE/movies/\""
code=$(curl -s -o "$B" -w "%{http_code}" "$ORIGIN/webseries")
check "GET /webseries (bare) -> 200" "200" "$code"
contain "bare /webseries: canonical consolidates to /webseries/" "$(cat "$B")" "rel=\"canonical\" href=\"$SITE/webseries/\""

# --- public landings ---
for r in movies webseries live-tv browse; do
  code=$(fetch "/$r/")
  check "GET /$r/ -> 200" "200" "$code"
  P=$(cat "$B")
  contain "/$r/: canonical self-reference" "$P" "rel=\"canonical\" href=\"$SITE/$r/\""
  contain "/$r/: has <h1>" "$P" "<h1"
  contain "/$r/: has meta description" "$P" 'name="description"'
  notcontain "/$r/: no m3u8" "$P" "m3u8"
  notcontain "/$r/: no raw http artwork" "$P" 'src="http://'
done

# --- detail page: real slug (skip the /movies/ landing itself) ---
SLUG=$(curl -s --max-time 30 "$ORIGIN/sitemap.xml" | grep -o "$SITE/movies/[a-z0-9-]*-[0-9]*/" | head -1 | sed "s|$SITE||")
code=$(fetch "$SLUG")
check "GET $SLUG -> 200" "200" "$code"
P=$(cat "$B")
contain "movie detail: canonical self-reference" "$P" "rel=\"canonical\" href=\"$SITE$SLUG\""
contain "movie detail: unique <title>" "$P" "<title>"
notcontain "movie detail: no stream-proxy refs" "$P" "stream-proxy"
notcontain "movie detail: no /api/zeo/vod refs" "$P" "/api/zeo/vod"

# --- invalid slug -> real 404 ---
code=$(fetch "/movies/this-slug-does-not-exist-999999/")
check "GET /movies/invalid/ -> 404" "404" "$code"
code=$(fetch "/live-tv/no-such-channel-xyz/")
check "GET /live-tv/invalid/ -> 404" "404" "$code"

# --- private/personalized routes are NOT public pages ---
code=$(fetch "/favorites")
check "GET /favorites (path) -> 404 (hash-only route)" "404" "$code"

# --- sitemap ---
code=$(fetch "/sitemap.xml")
check "GET /sitemap.xml -> 200" "200" "$code"
SM=$(cat "$B")
for u in "/" "/movies/" "/webseries/" "/live-tv/" "/browse/"; do
  contain "sitemap contains $SITE$u" "$SM" "<loc>$SITE$u</loc>"
done
notcontain "sitemap: no favorites" "$SM" "favorites"
notcontain "sitemap: no /admin" "$SM" "/admin"
notcontain "sitemap: no watch/session URLs" "$SM" "/watch/"
notcontain "sitemap: no hash URLs" "$SM" "#"
cnt=$(printf '%s' "$SM" | grep -o "<loc>" | wc -l | tr -d ' ')
echo "INFO  sitemap URL count: $cnt"

# --- robots + GSC file regression ---
code=$(fetch "/robots.txt")
check "GET /robots.txt -> 200" "200" "$code"
contain "robots: Sitemap directive" "$(cat "$B")" "Sitemap: $SITE/sitemap.xml"
code=$(fetch "/google0219847aa23e5a49.html")
check "GET GSC verification file -> 200" "200" "$code"
check "GSC file body intact" "google-site-verification: google0219847aa23e5a49.html" "$(cat "$B")"

# --- admin API still gated (regression) ---
code=$(curl -s -o "$B" -w "%{http_code}" "$ORIGIN/api/admin/seo/scans")
check "GET /api/admin/seo/scans unauth -> 401" "401" "$code"
contain "401 body reports configured:true" "$(cat "$B")" '"configured":true'

# --- SPA data APIs still healthy (regression) ---
code=$(curl -s -o "$B" -w "%{http_code}" "$ORIGIN/api/catalog/meta")
check "GET /api/catalog/meta -> 200" "200" "$code"
code=$(curl -s -o "$B" -w "%{http_code}" "$ORIGIN/api/zeo/meta")
check "GET /api/zeo/meta -> 200" "200" "$code"

echo "-------------------------"
echo "PASS=$pass FAIL=$fail"
rm -f "$H" "$B"
[ "$fail" -eq 0 ]
