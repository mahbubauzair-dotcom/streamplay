// Explore zeo.db for Indian/Pakistani drama content availability
import Database from "better-sqlite3";

const db = new Database("data/zeo/zeo.db", { readonly: true });

console.log("=== SERIES table schema ===");
console.log(db.prepare("SELECT sql FROM sqlite_master WHERE name='series'").get());

console.log("\n=== SERIES: langs distribution (top 25) ===");
const langs = db.prepare("SELECT langs, COUNT(*) n FROM series GROUP BY langs ORDER BY n DESC LIMIT 25").all();
for (const r of langs) console.log(`${r.n}\t${r.langs ?? "(null)"}`);

console.log("\n=== EPISODES table schema ===");
console.log(db.prepare("SELECT sql FROM sqlite_master WHERE name='episodes'").get());

console.log("\n=== SERIES groups column sample ===");
const grp = db.prepare("SELECT groups, COUNT(*) n FROM series GROUP BY groups ORDER BY n DESC LIMIT 15").all();
for (const r of grp) console.log(`${r.n}\t${r.groups ?? "(null)"}`);

console.log("\n=== Daily-date episodes: how many series have date-labeled episodes? ===");
const daily = db.prepare(`
  SELECT COUNT(DISTINCT sid) n FROM episodes WHERE label GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
`).get();
console.log("series with date-labeled episodes:", daily);

console.log("\n=== Sample daily-drama series (top by date-labeled episode count) ===");
const dailyTop = db.prepare(`
  SELECT s.id, s.name, s.year, s.langs, s.eps, COUNT(*) date_eps
  FROM episodes e JOIN series s ON s.id = e.sid
  WHERE e.label GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
  GROUP BY s.id ORDER BY date_eps DESC LIMIT 20
`).all();
for (const r of dailyTop) console.log(JSON.stringify(r));

console.log("\n=== Series name keywords: drama/serial/kundali/yeh/ etc ===");
const kw = db.prepare(`
  SELECT COUNT(*) n FROM series WHERE
  name LIKE '%drama%' OR name LIKE '%serial%' OR name LIKE '%saas%' OR name LIKE '%kundali%'
  OR name LIKE '%yeh%' OR name LIKE '%kumkum%' OR name LIKE '%meri%' OR name LIKE '%tere%'
  OR name LIKE '%ishq%' OR name LIKE '%pyaar%' OR name LIKE '%mohabbat%'
`).get();
console.log("keyword matches:", kw);

const kwSample = db.prepare(`
  SELECT id, name, year, langs, eps FROM series WHERE
  name LIKE '%drama%' OR name LIKE '%serial%' OR name LIKE '%saas%' OR name LIKE '%kundali%'
  OR name LIKE '%yeh%' OR name LIKE '%kumkum%' OR name LIKE '%meri%' OR name LIKE '%tere%'
  OR name LIKE '%ishq%' OR name LIKE '%pyaar%' OR name LIKE '%mohabbat%'
  ORDER BY eps DESC LIMIT 25
`).all();
for (const r of kwSample) console.log(JSON.stringify(r));

console.log("\n=== MOVIES: lang distribution ===");
const mlang = db.prepare("SELECT lang, COUNT(*) n FROM movies GROUP BY lang ORDER BY n DESC LIMIT 15").all();
for (const r of mlang) console.log(`${r.n}\t${r.lang ?? "(null)"}`);

console.log("\n=== MOVIES: cat values containing Drama ===");
const mcat = db.prepare("SELECT cat, COUNT(*) n FROM movies WHERE cat LIKE '%Dram%' GROUP BY cat ORDER BY n DESC LIMIT 15").all();
for (const r of mcat) console.log(`${r.n}\t${r.cat ?? "(null)"}`);

db.close();
