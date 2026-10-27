#!/usr/bin/env python3
"""Sum episodes/seasons across the whole production series pool via /api/catalog/series."""
import json
import time
import urllib.request

BASE = "https://stream.playbeatdigital.store/api/catalog/series"
LIMIT = 120


def fetch(page: int) -> dict:
    req = urllib.request.Request(f"{BASE}?page={page}&limit={LIMIT}")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def main() -> None:
    page, eps, seasons, seen = 1, 0, 0, 0
    total = None
    while True:
        d = fetch(page)
        total = d.get("total", total)
        items = d.get("items", [])
        if not items:
            break
        seen += len(items)
        eps += sum(i.get("eps") or 0 for i in items)
        seasons += sum(i.get("seasons") or 0 for i in items)
        if seen >= (total or 0):
            break
        page += 1
        time.sleep(0.15)

    print(f"series seen: {seen} / total: {total}")
    print(f"TOTAL EPISODES: {eps:,}")
    print(f"TOTAL SEASONS:  {seasons:,}")


if __name__ == "__main__":
    main()
