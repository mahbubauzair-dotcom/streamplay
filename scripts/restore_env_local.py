#!/usr/bin/env python3
"""Restore .env.local from Vercel's per-key decrypt endpoint (single env GET).

Usage: VERCEL_TOKEN=... python3 scripts/restore_env_local.py
Values are written to .env.local (chmod 600) and NEVER printed.
"""
import json
import os
import sys
import urllib.request

TOKEN = os.environ.get("VERCEL_TOKEN")
if not TOKEN:
    sys.exit("VERCEL_TOKEN required")

PROJECT = "prj_bjCpn7VSAjPxshr29asMV4jvqqa1"
KEYS = [
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "ZEO_SERVER",
    "ZEO_USERNAME",
    "ZEO_PASSWORD",
    "ZEO_USERNAME_2",
    "ZEO_PASSWORD_2",
]

lines = []
missing = []

# 1. list envs to map key -> env id (single-env GET requires the id, not the key)
req = urllib.request.Request(
    f"https://api.vercel.com/v10/projects/{PROJECT}/env",
    headers={"Authorization": f"Bearer {TOKEN}"},
)
with urllib.request.urlopen(req, timeout=20) as r:
    envs = json.load(r).get("envs", [])
id_by_key = {e["key"]: e["id"] for e in envs}

for key in KEYS:
    env_id = id_by_key.get(key)
    if not env_id:
        missing.append(key)
        print(f"{key}: not found on Vercel")
        continue
    url = f"https://api.vercel.com/v10/projects/{PROJECT}/env/{env_id}?decrypt=true&upsert=true"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {TOKEN}"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.load(r)
        # response has target->value map (production/preview/development)
        val = data.get("value") or data.get("production", {}).get("value") or next(
            (t["value"] for t in data.get("targets", {}).values() if t.get("value")), None
        )
        if val:
            lines.append(f"{key}={val}")
            print(f"{key}: restored")
        else:
            missing.append(key)
            print(f"{key}: no value in response")
    except Exception as e:
        missing.append(key)
        print(f"{key}: FAILED {e}")

if missing:
    print(f"MISSING: {missing}")

out = "/home/z/my-project/.env.local"
with open(out, "w") as f:
    f.write("\n".join(lines) + "\n")
os.chmod(out, 0o600)
print(f"wrote {out} with {len(lines)} keys")
