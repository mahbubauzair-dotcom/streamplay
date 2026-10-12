#!/usr/bin/env python3
"""Remove iptv-org / Free-TV attribution block from footer (owner request, 2026-10-12).

Removes:
  1. The two-link attribution <ul> (iptv-org/iptv + Free-TV/IPTV)
  2. The dangling lead-in sentence "Channel data from the open-source community:"
  3. The now-unused Github / Tv lucide-react imports

Keeps the honest disclaimer sentence "StreamPlay hosts no content — it links
to publicly available streams."

Idempotent: exits 0 with a notice if the block is already gone.
Run on the feat/homepage-redesign-2026 branch checkout.
"""
import re
import sys

PATH = "/home/z/my-project/src/components/tv/footer.tsx"
src = open(PATH, encoding="utf-8").read()

if "iptv-org/iptv — global channel index" not in src:
    print("ALREADY REMOVED — nothing to do")
    sys.exit(0)

# 1) remove the two-link attribution <ul> ... </ul>
m = re.search(
    r'[ \t]*<ul className="mt-2 space-y-1\.5 text-\[11px\]">.*?</ul>\n',
    src,
    re.S,
)
if not m or "iptv-org/iptv" not in m.group(0) or "Free-TV/IPTV" not in m.group(0):
    print("FAIL: attribution <ul> not matched")
    sys.exit(1)
src = src[: m.start()] + src[m.end():]

# 2) drop the dangling lead-in line (any indentation)
src, n_lead = re.subn(r"\n\s*Channel data from the open-source community:", "", src)

# 3) clean the lucide import: drop Github / Tv tokens, keep the rest
def _clean_import(mo):
    names = [n.strip() for n in mo.group(1).split(",") if n.strip() not in ("Github", "Tv")]
    return 'import { ' + ", ".join(names) + ' } from "lucide-react"' if names else ""

src, n_imp = re.subn(r'import \{([^}]*)\} from "lucide-react"', _clean_import, src, count=1)
if n_imp != 1:
    print("FAIL: lucide import not rewritten")
    sys.exit(1)

# final safety: no leftovers referencing the removed identifiers
bad = [
    line.strip()
    for line in src.splitlines()
    if re.search(r"\bGithub\b|<Tv[ /]|iptv-org/iptv|Free-TV/IPTV|open-source community", line)
    and "github.com/" not in line
]
if bad:
    print("FAIL: leftovers:", bad)
    sys.exit(1)

open(PATH, "w", encoding="utf-8").write(src)
print(f"OK — attribution removed (lead-in lines removed: {n_lead})")
