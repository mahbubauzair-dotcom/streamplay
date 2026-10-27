#!/usr/bin/env python3
"""Wire up the daily-catalog-sync GitHub Actions secrets.

Reads the IPTV line credentials from Vercel env (decrypted via the Vercel API
— values are never written to disk in plaintext), creates a Vercel deploy
hook, and sets the sealed GitHub Actions secrets:

  XTREAM_HOST          <- STREAMPLAY_PROVIDER_BASE_URL (scheme included)
  XTREAM_USER          <- STREAMPLAY_LINE_1_USER
  XTREAM_PASS          <- STREAMPLAY_LINE_1_PASS
  TMDB_API_KEY         <- passed via env (owner-supplied)
  VERCEL_DEPLOY_HOOK   <- created via the Vercel API in this run

Usage:
  VERCEL_TOKEN=<t> GITHUB_TOKEN=<t> [TMDB_API_KEY=<k>] \
    python3.13 scripts/set_github_secrets.py

Never prints secret values — only masked confirmations.
"""
import base64
import json
import os
import sys
import urllib.request

VERCEL_TOKEN = os.environ.get("VERCEL_TOKEN", "")
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "")
TMDB_API_KEY = os.environ.get("TMDB_API_KEY", "")
PROJECT_ID = "prj_bjCpn7VSAjPxshr29asMV4jvqqa1"
REPO = "mahbubauzair-dotcom/streamplay"

if not VERCEL_TOKEN or not GITHUB_TOKEN:
    sys.exit("VERCEL_TOKEN and GITHUB_TOKEN env vars required")


def api(url, method="GET", token=None, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url, data=data, method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read().decode()
    return json.loads(body) if body.strip() else {}


def mask(v: str) -> str:
    if not v:
        return "MISSING"
    return f"{v[:3]}…{v[-2:]} ({len(v)} ch)"


# ---------- 1. list env vars, find ids ----------
envs = api(f"https://api.vercel.com/v9/projects/{PROJECT_ID}/env", token=VERCEL_TOKEN)["envs"]


def find(key, target="production"):
    for e in envs:
        if e["key"] == key and target in (e.get("target") or []):
            return e
    for e in envs:  # fall back to any target
        if e["key"] == key:
            return e
    return None


def decrypt(key):
    e = find(key)
    if not e:
        return None
    d = api(
        f"https://api.vercel.com/v10/projects/{PROJECT_ID}/env/{e['id']}?decrypt=true",
        token=VERCEL_TOKEN,
    )
    return d.get("value") or d.get("decrypted")


provider_base = decrypt("STREAMPLAY_PROVIDER_BASE_URL") or ""
xt_host = decrypt("XTREAM_HOST") or ""
# Lines rotate/expire independently (line 1 & 6 verified dead on 2026-10-27;
# line 7 active with the longest expiry, line 4 next) — probe live lines and
# prefer the one that is actually Active, falling back in expiry order.
line_status = {}
for n in range(1, 8):
    u = decrypt(f"STREAMPLAY_LINE_{n}_USER")
    if not u:
        continue
    try:
        import urllib.error
        probe = urllib.request.Request(
            f"{provider_base or ('http://' + xt_host)}/player_api.php?username={u}&password={decrypt(f'STREAMPLAY_LINE_{n}_PASS')}",
            headers={"User-Agent": "Mozilla/5.0"},
        )
        with urllib.request.urlopen(probe, timeout=25) as r:
            ui = json.loads(r.read().decode()).get("user_info", {})
            line_status[n] = {"status": ui.get("status"), "exp": ui.get("exp_date") or 0}
    except Exception:
        line_status[n] = {"status": "unreachable", "exp": 0}
    print(f"line {n}: {line_status[n]['status']} (exp={line_status[n]['exp']})")
active = sorted(
    [n for n, s in line_status.items() if s["status"] == "Active"],
    key=lambda n: line_status[n]["exp"], reverse=True,  # longest expiry first
)
if not active:
    sys.exit("ERROR: no ACTIVE IPTV line found — renew a line in the panel first")
primary, fallback = active[0], (active[1] if len(active) > 1 else None)
print(f"using line {primary} (primary), line {fallback} (fallback)" if fallback else f"using line {primary} (single active line)")
xt_user = decrypt(f"STREAMPLAY_LINE_{primary}_USER") or ""
xt_pass = decrypt(f"STREAMPLAY_LINE_{primary}_PASS") or ""
xt_user_2 = decrypt(f"STREAMPLAY_LINE_{fallback}_USER") if fallback else ""
xt_pass_2 = decrypt(f"STREAMPLAY_LINE_{fallback}_PASS") if fallback else ""

# the playlist fetch needs a scheme; prefer the provider base URL
host = provider_base if provider_base.startswith("http") else (f"http://{xt_host}" if xt_host else "")
print(f"XTREAM_HOST  = {mask(host)}  ({host.split('://')[0] if '://' in host else 'no-scheme'})")
print(f"XTREAM_USER  = {mask(xt_user)}")
print(f"XTREAM_PASS  = {mask(xt_pass)}")

if not (host and xt_user and xt_pass):
    sys.exit("ERROR: could not resolve XTREAM credentials from Vercel env")
# ---------- 2. Vercel deploy hook (OPTIONAL — REST API does not support
# creating hooks reliably; the push-based deploy path is the primary trigger) ----------
deploy_hook = os.environ.get("VERCEL_DEPLOY_HOOK", "")
if deploy_hook:
    print("deploy hook : using VERCEL_DEPLOY_HOOK from env")
else:
    print("deploy hook : skipped (optional — create manually in Vercel → Settings → Git → Deploy Hooks if wanted)")

# ---------- 3. seal + set GitHub secrets ----------
pk = api(f"https://api.github.com/repos/{REPO}/actions/secrets/public-key", token=GITHUB_TOKEN)
from nacl import encoding, public as nacl_public

pk_obj = nacl_public.PublicKey(pk["key"].encode(), encoding.Base64Encoder())
sealed = nacl_public.SealedBox(pk_obj)

def set_secret(name, value):
    enc = sealed.encrypt(value.encode())
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/actions/secrets/{name}",
        data=json.dumps({
            "encrypted_value": base64.b64encode(enc).decode(),
            "key_id": pk["key_id"],
        }).encode(),
        method="PUT",
        headers={"Authorization": f"Bearer {GITHUB_TOKEN}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        code = r.status
    print(f"gh secret   : {name} set (HTTP {code})")

set_secret("XTREAM_HOST", host)
set_secret("XTREAM_USER", xt_user)
set_secret("XTREAM_PASS", xt_pass)
if xt_user_2:
    set_secret("XTREAM_USER_2", xt_user_2)
    set_secret("XTREAM_PASS_2", xt_pass_2)
if deploy_hook:
    set_secret("VERCEL_DEPLOY_HOOK", deploy_hook)
if TMDB_API_KEY:
    set_secret("TMDB_API_KEY", TMDB_API_KEY)

print("DONE — GitHub Actions secrets are live.")
