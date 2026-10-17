#!/usr/bin/env python3
"""Poll production until the Task 28 Part B deployment (SEO Center + dynamic robots.txt) is live.

Markers:
  - /robots.txt body contains "Disallow: /watch/" (new dynamic route; the old
    static file allowed everything)
  - /api/admin/session unauthenticated -> 401 configured:true (auth intact)
  - /sitemap.xml -> 200 (registry sitemap intact)
"""
import time
import urllib.request
import sys

BASE = "https://stream.playbeatdigital.store"
TIMEOUT_S = 420
INTERVAL = 12


def robots_live():
    try:
        req = urllib.request.Request(BASE + "/robots.txt", headers={"User-Agent": "deploy-poll"})
        with urllib.request.urlopen(req, timeout=15) as r:
            body = r.read().decode()
            ok = "Disallow: /watch/" in body and "Sitemap:" in body
            print(f"robots:{r.status} disallow-watch={'yes' if 'Disallow: /watch/' in body else 'no'}", flush=True)
            return ok
    except Exception as ex:
        print(f"robots:{getattr(ex, 'code', str(ex)[:50])}", flush=True)
        return False


def auth_intact():
    try:
        req = urllib.request.Request(BASE + "/api/admin/session", headers={"User-Agent": "deploy-poll"})
        with urllib.request.urlopen(req, timeout=15) as r:
            print(f"session:{r.status}", flush=True)
            return False
    except Exception as ex:
        code = getattr(ex, "code", None)
        print(f"session:{code}", flush=True)
        return code == 401


def sitemap_ok():
    try:
        req = urllib.request.Request(BASE + "/sitemap.xml", headers={"User-Agent": "deploy-poll"})
        with urllib.request.urlopen(req, timeout=15) as r:
            print(f"sitemap:{r.status}", flush=True)
            return r.status == 200
    except Exception as ex:
        print(f"sitemap:{getattr(ex, 'code', str(ex)[:50])}", flush=True)
        return False


deadline = time.time() + TIMEOUT_S
while time.time() < deadline:
    a, b, c = robots_live(), auth_intact(), sitemap_ok()
    if a and b and c:
        print("DEPLOY LIVE: dynamic robots.txt served, auth intact, sitemap intact")
        sys.exit(0)
    time.sleep(INTERVAL)
print("TIMEOUT waiting for deploy")
sys.exit(1)
