#!/usr/bin/env python3
"""Classify Zeo entries by URL path: /live/ /movie/ /series/ + extension stats."""
import re, collections

SRC = '/home/z/my-project/data/zeo/playlist_plus.m3u'

path_counts = collections.Counter()
ext_counts = collections.Counter()
movie_groups = collections.Counter()
live_groups = collections.Counter()
series_groups = collections.Counter()
pair_re = re.compile(r'^#EXTINF:-1 ([^\n]*)\n([^\n#][^\n]*)', re.M)
attr_re = re.compile(r'([A-Za-z0-9_-]+)="([^"]*)"')
url_re = re.compile(r'(live|movie|series)/([^/]+)/([^/]+)/(\d+)\.(\w+)')

n = 0
with open(SRC, 'r', encoding='utf-8', errors='replace') as f:
    lines = f.readlines()

i = 0
while i < len(lines) - 1:
    line = lines[i]
    if line.startswith('#EXTINF'):
        url = lines[i+1].strip()
        if url and not url.startswith('#'):
            n += 1
            attrs = dict(attr_re.findall(line))
            g = attrs.get('group-title', '(none)')
            m = url_re.search(url)
            if m:
                kind = m.group(1)
                path_counts[kind] += 1
                ext_counts[m.group(5)] += 1
                if kind == 'movie': movie_groups[g] += 1
                elif kind == 'series': series_groups[g] += 1
                else: live_groups[g] += 1
            else:
                path_counts['(no match)'] += 1
        i += 2
    else:
        i += 1

print(f'Parsed pairs: {n:,}')
print('\n=== URL PATH KINDS ===')
for k, c in path_counts.most_common(15):
    print(f'{c:>9,}  /{k}/')
print('\n=== EXTENSIONS ===')
for k, c in ext_counts.most_common(20):
    print(f'{c:>9,}  .{k}')
print('\n=== TOP 30 MOVIE GROUPS ===')
for g, c in movie_groups.most_common(30):
    print(f'{c:>7,}  {g[:80]}')
print('\n=== TOP 30 LIVE GROUPS ===')
for g, c in live_groups.most_common(30):
    print(f'{c:>7,}  {g[:80]}')
print('\n=== TOP 15 SERIES GROUPS ===')
for g, c in series_groups.most_common(15):
    print(f'{c:>7,}  {g[:80]}')
