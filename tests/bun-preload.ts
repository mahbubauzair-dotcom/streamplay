/**
 * Bun test preload (bunfig.toml [test] preload).
 *
 * Two shims, TESTS ONLY:
 * 1. "server-only" — resolve to an empty module so server-only SEO modules
 *    can be imported directly by unit tests.
 * 2. "better-sqlite3" — map to bun:sqlite. Bun 1.3.14 crashes in this
 *    environment with a NAPI fatal error inside the real native addon
 *    (production runs under Node on Vercel and is unaffected). bun:sqlite
 *    is API-compatible for the calls our data layer makes:
 *    new Database(path, {readonly}), db.pragma(sql), db.prepare(sql) with
 *    .all()/.get() returning plain row objects (get() -> null when absent,
 *    which callers normalize via `?? null`).
 */
import { plugin } from "bun"
import { Database as BunDatabase } from "bun:sqlite"

class SqliteBunShim {
  private db: InstanceType<typeof BunDatabase>

  constructor(path: string, opts?: { readonly?: boolean; fileMustExist?: boolean }) {
    this.db = new BunDatabase(path, { readonly: opts?.readonly ?? false })
  }

  pragma(sql: string) {
    // better-sqlite3's pragma() takes the statement WITHOUT the "pragma"
    // keyword (e.g. "query_only = 1"); bun:sqlite needs the full statement.
    this.db.run(`PRAGMA ${sql}`)
  }

  prepare(sql: string) {
    return this.db.prepare(sql)
  }

  exec(sql: string) {
    this.db.run(sql)
  }

  close() {
    this.db.close()
  }
}

plugin({
  name: "streamplay-test-shims",
  setup(build) {
    build.module("server-only", () => ({
      loader: "object",
      exports: {},
    }))
    build.module("better-sqlite3", () => ({
      loader: "object",
      exports: { __esModule: true, default: SqliteBunShim },
    }))
  },
})
