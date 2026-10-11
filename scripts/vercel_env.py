#!/usr/bin/env python3
"""Set Vercel env vars for the streamplay project — secrets never hardcoded.

Usage:
  VERCEL_TOKEN=<token> python3 scripts/vercel_env.py <env-file> [project-id]

Reads KEY=VALUE pairs from the given env file and upserts each as an
encrypted Vercel env var (production + preview + development).
Defaults the env file to .env.local and reads the project id from
.vercel/project.json when not passed.
"""
import json
import os
import sys
import urllib.request

TOKEN = os.environ.get("VERCEL_TOKEN")
if not TOKEN:
    sys.exit("VERCEL_TOKEN env var required (never hardcode it here)")

env_file = sys.argv[1] if len(sys.argv) > 1 else ".env.local"
project = (
    sys.argv[2]
    if len(sys.argv) > 2
    else json.load(open(".vercel/project.json"))["projectId"]
)

env = {}
for line in open(env_file):
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip()

targets = ["production", "preview", "development"]
failed = False
for key, value in env.items():
    payload = json.dumps(
        {"key": key, "value": value, "type": "encrypted", "target": targets}
    ).encode()
    req = urllib.request.Request(
        f"https://api.vercel.com/v10/projects/{project}/env?upsert=true",
        data=payload,
        method="POST",
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req) as r:
            print(f"{key}: HTTP {r.status} — set for {','.join(targets)}")
    except urllib.error.HTTPError as e:
        print(f"{key}: HTTP {e.code} — {e.read().decode()[:200]}")
        failed = True

sys.exit(1 if failed else 0)
