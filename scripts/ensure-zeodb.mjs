// Build-time guard: make sure data/zeo/zeo.db exists before `next build`.
// - If zeo.db is present (local dev / CLI deploy where the file ships), no-op.
// - Otherwise materialize it from the committed zeo.db.gz (git-based Vercel
//   deploys check out the repo, where the raw db is gitignored).
// The raw db stays gitignored (58MB binary churn); the .gz (~16MB) is the
// committed artifact — regenerate with: scripts/build_zeo_db.py && gzip -k9.
import { existsSync, statSync, createWriteStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { pipeline } from "node:stream/promises";

const db = new URL("../data/zeo/zeo.db", import.meta.url).pathname;
const gz = `${db}.gz`;

if (existsSync(db) && statSync(db).size > 1_000_000) {
  console.log(`[ensure-zeodb] zeo.db present (${(statSync(db).size / 1e6).toFixed(1)} MB) — ok`);
  process.exit(0);
}

if (!existsSync(gz)) {
  console.error(
    `[ensure-zeodb] FATAL: neither data/zeo/zeo.db nor data/zeo/zeo.db.gz found.\n` +
      `  Regenerate locally: python3 scripts/build_zeo_db.py && gzip -k9 data/zeo/zeo.db`,
  );
  process.exit(1);
}

await pipeline(
  (await import("node:fs")).createReadStream(gz),
  createGunzip(),
  createWriteStream(db),
);

const size = statSync(db).size;
if (size < 1_000_000) {
  console.error(`[ensure-zeodb] FATAL: decompressed db too small (${size} bytes)`);
  process.exit(1);
}
console.log(`[ensure-zeodb] decompressed ${gz} -> ${db} (${(size / 1e6).toFixed(1)} MB)`);
