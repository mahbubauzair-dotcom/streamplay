#!/usr/bin/env python3
"""One-shot auth migration transform for SEO admin panels.

- fetch( -> adminFetch( for /api/admin/* calls
- strips manual `Authorization: Bearer ${token}` / auth(token) header objects
  (adminFetch attaches the Supabase session token itself)
"""
import re
import sys

FILES = [
    "src/components/seo/metadata-panel.tsx",
    "src/components/seo/gsc-panel.tsx",
]

for path in FILES:
    src = open(path).read()
    orig = src

    # 1) auth(token) helper usages inside headers
    #    { headers: auth(token) }                      -> {}
    #    { headers: { ...auth(token), "content-type": ... } } -> { "content-type": ... }
    #    { headers: auth(token), ...rest }             -> { ...rest }
    src = re.sub(r"\{\s*headers:\s*auth\(token\)\s*\}", "{}", src)
    src = re.sub(r"\{\s*headers:\s*\{\s*\.\.\.auth\(token\),\s*", "{ headers: {", src)

    # 2) explicit Bearer token headers
    #    { Authorization: `Bearer ${token}` }                    -> (drop whole headers obj if lone)
    #    { Authorization: `Bearer ${token}`, "content-type": ... } -> { "content-type": ... }
    src = re.sub(r"\{\s*Authorization:\s*`Bearer \$\{token\}`\s*\}", "{}", src)
    src = re.sub(r"\{\s*Authorization:\s*`Bearer \$\{token\}`,\s*", "{", src)
    src = re.sub(r"headers:\s*\{\s*Authorization:\s*`Bearer \$\{token\}`\s*\},?\s*", "", src)

    # 3) drop now-empty headers objects: { headers: {} }
    src = re.sub(r"\{\s*headers:\s*\{\}\s*\}", "{}", src)

    # 4) fetch( -> adminFetch( ONLY for admin API endpoints
    src = re.sub(r"(?<![\w.])fetch\((\s*[\"'`]/api/admin/)", r"adminFetch(\1", src)
    src = re.sub(r"(?<![\w.])fetch\(\s*(`/api/admin)", r"adminFetch(\1", src)

    if src != orig:
        open(path, "w").write(src)
        print(f"updated {path}")
    else:
        print(f"NO CHANGE {path}")

# report leftovers
for path in FILES:
    src = open(path).read()
    for i, line in enumerate(src.splitlines(), 1):
        if "Bearer ${token}" in line or "auth(token)" in line:
            print(f"LEFTOVER {path}:{i}: {line.strip()[:100]}")
