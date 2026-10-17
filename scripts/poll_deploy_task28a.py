#!/usr/bin/env python3
"""Poll production until the Task 28 Part A deployment (Supabase admin auth) is live.

Markers:
  - /api/admin/session unauthenticated -> 401 with {"error":"unauthenticated","configured":true}
    (new shape; the retired ADMIN_TOKEN system returned a different body/status)
  - /hero/live-news.jpg -> 200 (previous deploy content still intact — regression marker)
"""
import json
import time
import urllib.request
import urllib.error
import sys

BASE = "https://stream.playbeatdigital.store"
TIMEOUT_S = 420
INTERVAL = 12


def check_session():
    """Return True when the new auth system is confirmed live."""
    try:
        req = urllib.request.Request(BASE + "/api/admin/session", headers={"User-Agent": "deploy-poll"})
        with urllib.request.urlopen(req, timeout=15) as r:
            body = json.loads(r.read().decode())
            print(f"session:{r.status} {body}")
            return False  # 200 without credentials would be a security regression!
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode())
        except Exception:
            body = {}
        state = f"session:{e.code} {body}"
        ok = (
            e.code == 401
            and body.get("error") == "unauthenticated"
            and body.get("configured") is True
        )
        print(state, flush=True)
        return ok
    except Exception as ex:
        print(f"session:{str(ex)[:60]}", flush=True)
        return False


def check_regression():
    try:
        req = urllib.request.Request(BASE + "/hero/live-news.jpg", headers={"User-Agent": "deploy-poll"})
        with urllib.request.urlopen(req, timeout=15) as r:
            print(f"hero-marker:{r.status}", flush=True)
            return r.status == 200
    except Exception as ex:
        print(f"hero-marker:{getattr(ex, 'code', str(ex)[:40])}", flush=True)
        return False


deadline = time.time() + TIMEOUT_S
while time.time() < deadline:
    a = check_session()
    b = check_regression()
    if a and b:
        print("DEPLOY LIVE: new auth shape confirmed, prior content intact")
        sys.exit(0)
    time.sleep(INTERVAL)
print("TIMEOUT waiting for deploy")
sys.exit(1)
