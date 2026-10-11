#!/usr/bin/env python3
"""Sample movie/series titles + logo presence to design the parser."""
import re, collections, random

SRC = '/home/z/my-project/data/zeo/playlist_plus.m3u'
attr_re = re.compile(r'([A-Za-z0-9_-]+)="([^"]*)"')
url_re = re.compile(r'(live|movie|series)/([^/]+)/([^/]+)/(\d+)\.(\w+)')

movies, series_eps, live = [], [], []
with open(SRC, 'r', encoding='utf-8', errors='replace') as f:
    lines = f.readlines()

i = 0
while i < len(lines) - 1:
    line = lines[i]
    if line.startswith('#EXTINF'):
        url = lines[i+1].strip() if i+1 < len(lines) else ''
        if url and not url.startswith('#'):
            attrs = dict(attr_re.findall(line))
            m = url_re.search(url)
            if m:
                kind = m.group(1)
                entry = {
                    'name': line.split(',', 1)[1].strip() if ',' in line else '',
                    'logo': attrs.get('tvg-logo', ''),
                    'group': attrs.get('group-title', ''),
                    'id': m.group(4), 'ext': m.group(5),
                }
                if kind == 'movie': movies.append(entry)
                elif kind == 'series': series_eps.append(entry)
                else: live.append(entry)
        i += 2
    else:
        i += 1

print(f'movies={len(movies)} series_eps={len(series_eps)} live={len(live)}')

def logo_rate(entries):
    with_logo = sum(1 for e in entries if e['logo'].startswith('http'))
    return with_logo, f'{100*with_logo/max(1,len(entries)):.1f}%'

print(f'movie logo: {logo_rate(movies)}')
print(f'series logo: {logo_rate(series_eps)}')
print(f'live logo: {logo_rate(live)}')

print('\n=== 30 RANDOM MOVIE NAMES + GROUPS ===')
random.seed(7)
for e in random.sample(movies, 30):
    print(f"  [{e['group'][:28]:28}] {e['name'][:75]}")

print('\n=== 25 RANDOM SERIES EP NAMES ===')
for e in random.sample(series_eps, 25):
    print(f"  [{e['group'][:28]:28}] {e['name'][:75]}")

print('\n=== 10 RANDOM LIVE NAMES ===')
for e in random.sample(live, 10):
    print(f"  [{e['group'][:28]:28}] {e['name'][:60]}")

# logo host distribution for movies
hosts = collections.Counter()
for e in movies:
    if e['logo'].startswith('http'):
        try: hosts[re.match(r'https?://([^/]+)', e['logo']).group(1)] += 1
        except Exception: pass
print('\n=== MOVIE LOGO HOSTS (top 10) ===')
for h, c in hosts.most_common(10):
    print(f'{c:>7,}  {h}')

# sample logos urls
print('\n=== 5 SAMPLE MOVIE LOGO URLS ===')
for e in random.sample([e for e in movies if e['logo'].startswith('http')], 5):
    print(' ', e['logo'][:120])
