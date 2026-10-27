#!/usr/bin/env python3
"""
Build the StreamPlay Zeo VOD catalog (SQLite) from the m3u_plus playlist.

Outputs:
  data/zeo/zeo.db        — movies / series / episodes / meta tables
  data/zeo/zeo-meta.json — small summary for UI badges

Design notes:
  * Credentials NEVER go into the DB — only numeric stream ids + extensions.
    Stream URLs are constructed server-side from env vars at request time.
  * NSFW groups (XXX / adult) are excluded entirely.
  * Movies: language prefix stripped, year + quality extracted, junk cut.
  * Series: episodes parsed (SxxEyy, double-season "S68 S3220 E226", daily
    dates "2024-05-12"), merged into series by normalized title.
  * Posters (96%+ TMDB) stored per movie / per series (most common episode logo).
"""
import re, sqlite3, json, hashlib, collections, sys, os, time

# Repo root derived from this script's location — the builder runs unchanged
# in the sandbox AND in GitHub Actions (scripts/sync_catalog.sh daily sync).
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ZEO_DIR = os.path.join(ROOT, 'data', 'zeo')
SRC = os.environ.get('ZEO_SRC', os.path.join(ZEO_DIR, 'playlist_plus.m3u'))
DB_PATH = os.environ.get('ZEO_DB', os.path.join(ZEO_DIR, 'zeo.db'))
META_PATH = os.environ.get('ZEO_META', os.path.join(ZEO_DIR, 'zeo-meta.json'))

NSFW_RE = re.compile(r'(^xxx[\s\-:_]|[\s\-:_]xxx[\s\-:_(]|porn|adult|18\+|brazzers|nude|erotic|hustler|playboy|venus\b|penthouse)', re.I)

LANG_PREFIX_RE = re.compile(r'^[A-Z]{2,3}(?:-[A-Za-z]{1,6})?[:|\|]\s*')
EXTINF_TITLE_RE = re.compile(r'^#EXTINF:[^,]*(?:(?:tvg-[a-z-]+|group-title|csp-[^=]*)="[^"]*"\s*)+,?(.*)$')
YEAR_RE = re.compile(r'[\(\.\s\-]((?:19|20)\d{2})[\)\.\s\-]?$')
YEAR_ANY_RE = re.compile(r'[\(\s\.\-]((?:19|20)\d{2})[\)\s\.\-]?')
QUALITY_RE = re.compile(r'\b(4K|2160p|1080[pi]|720p|480p|HDRip|WEB-?DL|WEBRip|BluRay|BRRip|DVDRip|HDTV)\b', re.I)
DATE_EP_RE = re.compile(r'^(.*?)\s*[\(\[]?((?:20|19)\d{2})-(\d{2})-(\d{2})[\)\]]?$')
SE_EP_RE = re.compile(r'^(.*?)\s*[\(\[]?\s*((?:S|Season)\s*\d{1,4}[\s\.]*)+[\s\.]*E(?:p(?:isode)?)?\s*(\d{1,4})', re.I)
SE_TOKEN_RE = re.compile(r'(?:S|Season)\s*(\d{1,4})', re.I)
MOVIE_DATE_RE = re.compile(r'^(.*?)\s*[\(\[]?((?:20|19)\d{2})-(\d{2})-(\d{2})[\)\]]?$')

def norm_key(name: str) -> str:
    """Normalized key for merging series across languages."""
    n = name.lower()
    n = re.sub(r'[^\w\s]', ' ', n, flags=re.UNICODE)
    n = re.sub(r'\s+', ' ', n).strip()
    return n

def clean_movie_name(raw: str):
    """Returns (clean_name, year, quality)."""
    name = raw.split('"')[0].strip()          # malformed junk cut
    name = LANG_PREFIX_RE.sub('', name)
    quality = None
    mq = QUALITY_RE.search(name)
    if mq:
        quality = mq.group(1).upper().replace('2160P', '4K')
        quality = {'1080I': '1080i'}.get(quality, quality)
        name = (name[:mq.start()] + ' ' + name[mq.end():])
    year = None
    # trailing "(2023)" / "- 2020" / " 2019"
    m = YEAR_RE.search(name)
    if m:
        year = int(m.group(1))
        name = name[:m.start()] + name[m.end():]
    else:
        m2 = YEAR_ANY_RE.search(name)
        if m2:
            # only trust mid-title year if short residual junk remains
            year = int(m2.group(1))
            rest = (name[:m2.start()] + name[m2.end():]).strip(' .-_')
            if len(rest) >= 2:
                name = rest
    name = MOVIE_DATE_RE.sub(r'\1', name)
    name = re.sub(r'[\s\.\-_]+$', '', name)
    name = re.sub(r'\s{2,}', ' ', name).strip(' -_.,')
    return name or raw.strip('"')[:80], year, quality

def parse_series_ep(raw: str):
    """
    Returns (series_name, season:int, episode:int|None, ep_label:str, year:int|None) or None.
    Handles: 'S01 E02' / 'S02E11' / 'S68 S3220 E226' / 'Show (2019) S01 E08'
             daily 'Show 2024-05-12'
    """
    name = raw.split('"')[0].strip()
    name = LANG_PREFIX_RE.sub('', name)

    m = DATE_EP_RE.match(name)
    if m:
        sname = m.group(1).strip(' .-_')
        label = f'{m.group(2)}-{m.group(3)}-{m.group(4)}'
        if sname:
            return sname, 0, None, label, None

    m = SE_EP_RE.match(name)
    if m:
        sname = m.group(1).strip(' .-_')
        ep = int(m.group(3))
        seas_tokens = SE_TOKEN_RE.findall(name[m.group(1).__len__():m.end(3)])
        if not seas_tokens:
            return None
        season = int(seas_tokens[-1])  # take LAST S-token (handles "S68 S3220 E226")
        if sname:
            # strip a trailing year from the series name: "Swamp Thing (2019)"
            ym = YEAR_RE.search(sname)
            year = None
            if ym:
                year = int(ym.group(1))
                sname = (sname[:ym.start()] + sname[ym.end():]).strip(' .-_')
            return sname, season, ep, None, year
    return None

def lang_from_group(group: str):
    tok = group.split('-', 1)[0].strip().upper()
    if 2 <= len(tok) <= 3 and tok.isalpha():
        return tok
    return None

def cat_from_group(group: str):
    # "EN - Action & Adventure" -> "Action & Adventure"; keep others as-is
    m = re.match(r'^[A-Z]{2,3}\s*-\s*(.+)$', group)
    return m.group(1).strip() if m else group

def main():
    t0 = time.time()
    attr_re = re.compile(r'([A-Za-z0-9_-]+)="([^"]*)"')
    url_re = re.compile(r'(live|movie|series)/([^/]+)/([^/]+)/(\d+)\.(\w+)')

    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    db = sqlite3.connect(DB_PATH)
    db.executescript('''
        PRAGMA journal_mode=OFF;
        CREATE TABLE movies (
          id INTEGER PRIMARY KEY, name TEXT NOT NULL, sort TEXT NOT NULL,
          year INTEGER, quality TEXT, lang TEXT, grp TEXT NOT NULL,
          cat TEXT, ext TEXT NOT NULL, logo TEXT
        );
        CREATE INDEX ix_movies_sort ON movies(sort);
        CREATE INDEX ix_movies_grp ON movies(grp);
        CREATE INDEX ix_movies_year ON movies(year);
        CREATE TABLE series (
          id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
          year INTEGER, langs TEXT, groups TEXT, eps INTEGER, logo TEXT
        );
        CREATE INDEX ix_series_name ON series(name);
        CREATE TABLE episodes (
          id INTEGER PRIMARY KEY, sid INTEGER NOT NULL, season INTEGER NOT NULL,
          episode INTEGER, label TEXT, lang TEXT, grp TEXT, ext TEXT NOT NULL,
          FOREIGN KEY (sid) REFERENCES series(id)
        );
        CREATE INDEX ix_ep_sid ON episodes(sid, season, episode, label);
        CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);
    ''')

    ins_m = db.execute  # placeholder
    cur = db.cursor()
    ins_movie = cur.execute  # noop guard

    m_rows = []
    series_map = {}   # key -> {'name','year','langs':set,'groups':set,'eps':[...], 'logos':Counter}
    n_total = n_nsfw = n_movies = n_eps = n_live = n_unparsed = 0
    nsfw_groups = collections.Counter()

    with open(SRC, 'r', encoding='utf-8', errors='replace') as f:
        lines = f.readlines()

    i = 0
    N = len(lines)
    while i < N - 1:
        line = lines[i]
        if not line.startswith('#EXTINF'):
            i += 1
            continue
        url = lines[i+1].strip() if i+1 < N else ''
        i += 2
        if not url or url.startswith('#'):
            continue
        n_total += 1
        m = url_re.search(url)
        if not m:
            continue
        kind, _u, _p, sid, ext = m.group(1), m.group(2), m.group(3), int(m.group(4)), m.group(5).lower()
        if ext in ('st', 'txt'):  # junk extensions observed in probe
            continue
        attrs = dict(attr_re.findall(line))
        group = attrs.get('group-title', '') or '(none)'
        # title = text after the final quoted attribute; tvg-name values may
        # themselves contain commas so naive split(',',1) yields junk
        tm = EXTINF_TITLE_RE.match(line)
        raw_name = tm.group(1).strip() if tm else (line.split(',', 1)[1].strip() if ',' in line else '')
        logo = attrs.get('tvg-logo', '')
        if not logo.startswith('http'):
            logo = ''

        if NSFW_RE.search(group):
            n_nsfw += 1
            nsfw_groups[group] += 1
            continue

        if kind == 'movie':
            name, year, quality = clean_movie_name(raw_name)
            if not name:
                continue
            lang = lang_from_group(group)
            sort = name.lower()
            m_rows.append((sid, name, sort, year, quality, lang, group, cat_from_group(group), ext, logo))
            n_movies += 1
        elif kind == 'series':
            parsed = parse_series_ep(raw_name)
            if not parsed:
                n_unparsed += 1
                continue
            sname, season, episode, label, syear = parsed
            key = norm_key(sname)
            if not key:
                n_unparsed += 1
                continue
            s = series_map.get(key)
            if not s:
                s = {'name': sname.strip(), 'year': None, 'langs': set(), 'groups': set(),
                     'eps': [], 'logos': collections.Counter()}
                series_map[key] = s
            if len(sname.strip()) > len(s['name']):
                s['name'] = sname.strip()
            if syear and not s['year']:
                s['year'] = syear
            else:
                ym = YEAR_RE.search(s['name'])
                if ym and not s['year']:
                    s['year'] = int(ym.group(1))
            lang = lang_from_group(group)
            if lang: s['langs'].add(lang)
            s['groups'].add(group)
            s['eps'].append((sid, season, episode, label, lang or '', group, ext))
            if logo: s['logos'][logo] += 1
            n_eps += 1
        else:
            n_live += 1  # counted, stored later (out of today's scope)

    # bulk insert movies
    cur.executemany('INSERT INTO movies VALUES (?,?,?,?,?,?,?,?,?,?)', m_rows)
    del m_rows

    # insert series + episodes
    n_series = 0
    for key, s in series_map.items():
        logo = s['logos'].most_common(1)[0][0] if s['logos'] else ''
        langs = ','.join(sorted(s['langs']))
        groups = ','.join(sorted(s['groups']))
        cur.execute('INSERT INTO series (key,name,year,langs,groups,eps,logo) VALUES (?,?,?,?,?,?,?)',
                    (key, s['name'], s['year'], langs, groups, len(s['eps']), logo))
        sid = cur.lastrowid
        seen = set()
        for (epid, season, episode, label, lang, grp, ext) in s['eps']:
            dedup = (season, episode or label, lang, ext)
            if dedup in seen:
                continue
            seen.add(dedup)
            cur.execute('INSERT INTO episodes (id,sid,season,episode,label,lang,grp,ext) VALUES (?,?,?,?,?,?,?,?)',
                        (epid, sid, season, episode, label, lang, grp, ext))
        n_series += 1
        if n_series % 5000 == 0:
            print(f'  series inserted: {n_series}')

    # season counts per series (denormalized for detail page)
    cur.execute('''CREATE TABLE seasons AS
        SELECT sid, season, COUNT(*) AS eps FROM episodes GROUP BY sid, season''')
    cur.execute('CREATE INDEX ix_seasons_sid ON seasons(sid)')

    cur.executemany('INSERT INTO meta VALUES (?,?)', [
        ('built_at', str(int(time.time()))),
        ('source', 'zeo'),
        ('total_extinf', str(n_total)),
        ('nsfw_filtered', str(n_nsfw)),
        ('movies', str(n_movies)),
        ('series', str(n_series)),
        ('episodes', str(n_eps)),
        ('live_unparsed', str(n_live)),
        ('series_unparsed_eps', str(n_unparsed)),
    ])
    db.commit()

    db.execute('VACUUM')
    db.commit()
    db.close()

    meta = {
        'builtAt': int(time.time()),
        'movies': n_movies,
        'series': n_series,
        'episodes': n_eps,
        'nsfwFiltered': n_nsfw,
        'liveChannels': n_live,
    }
    with open(META_PATH, 'w') as f:
        json.dump(meta, f, indent=1)

    print(f'DONE in {time.time()-t0:.1f}s')
    print(json.dumps(meta, indent=1))
    print(f'db size: {os.path.getsize(DB_PATH)/1e6:.1f} MB')
    print('nsfw groups:', ', '.join(f'{g}({c})' for g, c in nsfw_groups.most_common(12)))

if __name__ == '__main__':
    main()
