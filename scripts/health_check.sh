#!/usr/bin/env bash
# StreamPlay production health sweep — run: bash scripts/health_check.sh
BASE="https://stream.playbeatdigital.store"
PASS=0; FAIL=0
ok(){ echo "  ✅ $1"; PASS=$((PASS+1)); }
bad(){ echo "  ❌ $1"; FAIL=$((FAIL+1)); }

echo "── 1. Public pages ──────────────────────────────"
for p in "/" "/movies/" "/webseries/" "/live-tv/" "/browse/" "/drama/" "/favorites/"; do
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$BASE$p")
  [ "$code" = "200" ] && ok "$p -> $code" || bad "$p -> $code (expected 200)"
done

echo "── 2. Admin pages (Bootstrap shell) ─────────────"
for p in "/admin" "/admin/seo" "/admin/movies" "/admin/webseries" "/admin/seo/settings"; do
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$BASE$p")
  [ "$code" = "200" ] && ok "$p -> $code" || bad "$p -> $code (expected 200)"
done
admin_html=$(curl -s --max-time 15 "$BASE/admin")
echo "$admin_html" | grep -q "sp-admin" && ok "/admin serves sp-admin Bootstrap shell" || bad "/admin missing sp-admin marker"
bs_ok=0
for c in $(echo "$admin_html" | grep -o '/_next/static/chunks/[a-z0-9]*\.css' | sort -u); do
  n=$(curl -s --max-time 15 "$BASE$c" | grep -c "sp-admin")
  [ "$n" -gt 0 ] && bs_ok=1
done
[ "$bs_ok" = "1" ] && ok "/admin serves compiled Bootstrap+sp-admin CSS chunk" || bad "/admin CSS chunk missing sp-admin rules"

echo "── 3. Admin API auth gates (must reject) ────────"
r1=$(curl -s --max-time 15 "$BASE/api/admin/session")
echo "$r1" | grep -q '"configured":true' && echo "$r1" | grep -q '"error"' \
  && ok "unauthenticated /api/admin/session -> $r1" || bad "unauth session unexpected: $r1"
r2=$(curl -s --max-time 15 -H "Authorization: Bearer totally-forged-token" "$BASE/api/admin/session")
echo "$r2" | grep -q '"error"' && ok "forged bearer rejected -> $r2" || bad "forged bearer NOT rejected: $r2"
code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 -H "Authorization: Bearer totally-forged-token" "$BASE/api/admin/catalog?kind=movie")
[ "$code" = "401" ] && ok "forged bearer on /api/admin/catalog -> 401" || bad "catalog gate -> $code (expected 401)"

echo "── 4. SEO infrastructure ────────────────────────"
robots=$(curl -s --max-time 15 "$BASE/robots.txt")
echo "$robots" | grep -q "Disallow: /admin" && ok "robots.txt disallows /admin" || bad "robots.txt missing /admin disallow"
echo "$robots" | grep -q "Disallow: /api/" && ok "robots.txt disallows /api/" || bad "robots.txt missing /api/ disallow"
echo "$robots" | grep -qi "^Sitemap:" && ok "robots.txt declares Sitemap" || bad "robots.txt missing Sitemap line"
sm=$(curl -s --max-time 30 "$BASE/sitemap.xml")
n=$(echo "$sm" | grep -o "<loc>" | wc -l)
[ "$n" -gt 1000 ] && ok "sitemap.xml has $n URLs" || bad "sitemap.xml only $n URLs"
echo "$sm" | grep -q "<urlset" && ok "sitemap.xml is valid XML urlset" || bad "sitemap.xml malformed"

echo "── 5. Homepage content spot-check ───────────────"
home=$(curl -s --max-time 15 "$BASE/")
echo "$home" | grep -qi "<title>" && echo "$home" | grep -qi "streamplay" && ok "homepage title + brand present" || bad "homepage title/brand missing"
home_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$BASE/hero/live-news.jpg")
[ "$home_code" = "200" ] && ok "hero asset /hero/live-news.jpg -> 200" || bad "hero asset -> $home_code"

echo "── 6. TLS certificate ───────────────────────────"
exp=$(echo | openssl s_client -servername stream.playbeatdigital.store -connect stream.playbeatdigital.store:443 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
[ -n "$exp" ] && ok "TLS valid until: $exp" || bad "TLS check failed"

echo ""
echo "════════ RESULT: $PASS passed, $FAIL failed ════════"
[ "$FAIL" = "0" ]
