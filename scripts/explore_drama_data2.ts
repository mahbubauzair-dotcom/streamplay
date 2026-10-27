// Round 2: groups-based origin signals + eligibility counts for drama subset
import Database from "better-sqlite3";
const db = new Database("data/zeo/zeo.db", { readonly: true });

console.log("=== Groups of the known IN soaps (ids 6004,6011,6009,6007,6008,6013,5999) ===");
for (const r of db.prepare("SELECT id,name,groups,langs,eps,year,logo!='' has_logo FROM series WHERE id IN (6004,6011,6009,6007,6008,6013,5999,232,154,167)").all())
  console.log(JSON.stringify(r));

console.log("\n=== All series groups containing IN/PK/BD ===");
for (const r of db.prepare("SELECT groups, COUNT(*) n FROM series WHERE groups LIKE 'IN -%' OR groups LIKE 'PK -%' OR groups LIKE 'BD -%' GROUP BY groups ORDER BY n DESC").all())
  console.log(`${r.n}\t${r.groups}`);

console.log("\n=== DRAMA SERIES eligibility (groups IN-/PK-/BD- OR langs IN/PK/BD), logo+eps gates, NO year gate ===");
const q = db.prepare(`
  SELECT COUNT(*) n FROM series
  WHERE logo != '' AND eps > 0 AND LENGTH(TRIM(name)) >= 3
    AND (groups LIKE 'IN -%' OR groups LIKE 'PK -%' OR groups LIKE 'BD -%'
         OR langs LIKE '%IN%' OR langs LIKE '%PK%' OR langs LIKE '%BD%')
`).get();
console.log("eligible drama series (no year gate):", q.n);

console.log("\n=== Of those, how many have year IS NULL (i.e. NEW to public registry) ===");
const qNull = db.prepare(`
  SELECT COUNT(*) n FROM series
  WHERE logo != '' AND eps > 0 AND LENGTH(TRIM(name)) >= 3 AND year IS NULL
    AND (groups LIKE 'IN -%' OR groups LIKE 'PK -%' OR groups LIKE 'BD -%'
         OR langs LIKE '%IN%' OR langs LIKE '%PK%' OR langs LIKE '%BD%')
`).get();
console.log("with null year:", qNull.n);

console.log("\n=== Top 30 drama series by eps (the daily-soap priority list) ===");
for (const r of db.prepare(`
  SELECT id, name, year, langs, groups, eps FROM series
  WHERE logo != '' AND eps > 0 AND LENGTH(TRIM(name)) >= 3
    AND (groups LIKE 'IN -%' OR groups LIKE 'PK -%' OR groups LIKE 'BD -%'
         OR langs LIKE '%IN%' OR langs LIKE '%PK%' OR langs LIKE '%BD%')
  ORDER BY eps DESC LIMIT 30
`).all()) console.log(JSON.stringify(r));

console.log("\n=== Pakistani-only eligible ===");
const pk = db.prepare(`
  SELECT COUNT(*) n FROM series
  WHERE logo != '' AND eps > 0 AND LENGTH(TRIM(name)) >= 3
    AND (groups LIKE 'PK -%' OR langs LIKE '%PK%')
`).get();
console.log("PK eligible:", pk.n);
for (const r of db.prepare(`
  SELECT id, name, year, langs, eps FROM series
  WHERE logo != '' AND eps > 0 AND LENGTH(TRIM(name)) >= 3
    AND (groups LIKE 'PK -%' OR langs LIKE '%PK%')
  ORDER BY eps DESC LIMIT 12
`).all()) console.log(JSON.stringify(r));

console.log("\n=== DRAMA MOVIES: eligible per existing movie gates + lang IN + cat Dram ===");
const dm = db.prepare(`
  WITH base AS (
    SELECT id, name, sort, year, quality, lang, cat, ext, logo,
      ROW_NUMBER() OVER (
        PARTITION BY sort, year
        ORDER BY CASE ext WHEN 'mp4' THEN 0 WHEN 'mkv' THEN 1 ELSE 2 END,
                 CASE lang WHEN 'EN' THEN 0 ELSE 1 END,
                 CASE WHEN logo != '' THEN 0 ELSE 1 END, id DESC) AS rn,
      MAX(CASE WHEN quality IS NOT NULL AND quality != '' THEN quality END) OVER (PARTITION BY sort, year) AS best_quality
    FROM movies)
  SELECT COUNT(*) n FROM base
  WHERE rn = 1 AND logo != '' AND year IS NOT NULL AND year BETWEEN 1900 AND 2027
    AND LENGTH(TRIM(name)) >= 2 AND best_quality IS NOT NULL
    AND lang = 'IN' AND cat LIKE '%Dram%'
`).get();
console.log("eligible Hindi drama movies:", dm.n);

console.log("\n=== sample drama movies ===");
const dms = db.prepare(`
  WITH base AS (
    SELECT id, name, sort, year, quality, lang, cat, ext, logo,
      ROW_NUMBER() OVER (
        PARTITION BY sort, year
        ORDER BY CASE ext WHEN 'mp4' THEN 0 WHEN 'mkv' THEN 1 ELSE 2 END,
                 CASE lang WHEN 'EN' THEN 0 ELSE 1 END,
                 CASE WHEN logo != '' THEN 0 ELSE 1 END, id DESC) AS rn,
      MAX(CASE WHEN quality IS NOT NULL AND quality != '' THEN quality END) OVER (PARTITION BY sort, year) AS best_quality
    FROM movies)
  SELECT id, name, year, lang, cat, best_quality FROM base
  WHERE rn = 1 AND logo != '' AND year IS NOT NULL AND year BETWEEN 1900 AND 2027
    AND LENGTH(TRIM(name)) >= 2 AND best_quality IS NOT NULL
    AND lang = 'IN' AND cat LIKE '%Dram%'
  ORDER BY year DESC LIMIT 10
`).all();
for (const r of dms) console.log(JSON.stringify(r));

db.close();
