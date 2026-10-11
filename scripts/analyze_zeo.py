#!/usr/bin/env python3
"""Analyze Zeo playlist structure: groups, types, counts."""
import re, json, collections, sys

SRC = '/home/z/my-project/data/zeo/playlist_plus.m3u'

group_counts = collections.Counter()
type_counts = collections.Counter()
movie_groups = collections.Counter()
series_groups = collections.Counter()
live_groups = collections.Counter()
ext_samples = collections.Counter()
total = 0

attr_re = re.compile(r'([A-Za-z0-9_-]+)="([^"]*)"')

with open(SRC, 'r', encoding='utf-8', errors='replace') as f:
    for line in f:
        if not line.startswith('#EXTINF'):
            continue
        total += 1
        attrs = dict(attr_re.findall(line))
        g = attrs.get('group-title', '(none)')
        group_counts[g] += 1
        # classify by common conventions
        gl = g.lower()
        if total <= 5:
            print('SAMPLE:', line[:300])
        # count extension in URL later? we need the next non-comment line

print(f'\nTotal EXTINF: {total}')
print(f'Unique groups: {len(group_counts)}')
print('\n=== TOP 60 GROUPS ===')
for g, c in group_counts.most_common(60):
    print(f'{c:>8}  {g[:90]}')

# classify
print('\n=== CLASSIFICATION ATTEMPT ===')
movie_kw = ['movie', 'vod', 'film', 'cinema', '4k movies', 'movies']
series_kw = ['series', 'tv show', 'shows', 'season', 'episode']
mv = sv = lv = ot = 0
for g, c in group_counts.items():
    gl = g.lower()
    if any(k in gl for k in series_kw):
        sv += c
    elif any(k in gl for k in movie_kw):
        mv += c
    else:
        lv += c
print(f'Movie-ish groups: {mv:,} entries')
print(f'Series-ish groups: {sv:,} entries')
print(f'Other (live?): {lv:,} entries')
