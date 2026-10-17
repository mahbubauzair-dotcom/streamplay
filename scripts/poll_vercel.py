#!/usr/bin/env python3
"""Poll Vercel for the deployment of a given commit sha until READY/Error.

Usage: python3 scripts/poll_vercel.py <commit-sha-prefix> [timeout-seconds]
Reads VERCEL_TOKEN / VERCEL_PROJECT_ID / VERCEL_TEAM_ID from env (source
/home/z/.secrets/streamplay-tokens first). Prints deployment status lines.
"""
import json
import os
import sys
import time
import urllib.request

sha_prefix = sys.argv[1] if len(sys.argv) > 1 else ""
timeout = int(sys.argv[2]) if len(sys.argv) > 2 else 240

token = os.environ["VERCEL_TOKEN"]
project = os.environ["VERCEL_PROJECT_ID"]
team = os.environ["VERCEL_TEAM_ID"]
base = f"https://api.vercel.com/v6/deployments?projectId={project}&teamId={team}&limit=8"


def get(url: str) -> dict:
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


deadline = time.time() + timeout
seen_states = {}
result = None
while time.time() < deadline:
    data = get(base)
    for d in data.get("deployments", []):
        meta = d.get("meta", {}) or {}
        commit = str(meta.get("githubCommitSha", "") or meta.get("gitCommitSha", ""))
        if sha_prefix and not commit.startswith(sha_prefix):
            continue
        key = d["uid"]
        state = d.get("state") or d.get("readyState")
        if seen_states.get(key) != state:
            seen_states[key] = state
            print(f"[{d['uid']}] sha={commit[:7]} state={state} url={d.get('url')}", flush=True)
        result = d
        if state in ("READY", "ERROR", "CANCELED"):
            break
    if result and (result.get("state") or result.get("readyState")) in ("READY", "ERROR", "CANCELED"):
        break
    time.sleep(6)

if not result:
    print("NO_MATCHING_DEPLOYMENT_FOUND")
    sys.exit(1)

final = result.get("state") or result.get("readyState")
print(f"FINAL {final} uid={result['uid']} url={result.get('url')} created={result.get('created')}")
sys.exit(0 if final == "READY" else 2)
