#!/usr/bin/env node
/**
 * Start the StreamPlay preview server as a detached double-fork daemon
 * (the only spawn pattern that survives between Bash tool calls in this
 * environment). Runs the Next.js standalone build with node — NOT bun
 * (bun 1.3.14 NAPI-crashes on better-sqlite3 in /api/zeo/*).
 *
 * Usage: node scripts/start_preview.mjs [port=3000]
 */
import { spawn } from "node:child_process"
import { openSync } from "node:fs"

const PORT = process.argv[2] || "3000"
const OUT = "/home/z/my-project/preview-server.log"

const logFd = openSync(OUT, "a")

const child = spawn("node", [".next/standalone/server.js"], {
  cwd: "/home/z/my-project",
  detached: true,
  stdio: ["ignore", logFd, logFd],
  env: {
    ...process.env,
    PORT,
    HOSTNAME: "0.0.0.0",
    NODE_ENV: "production",
  },
})

child.unref()
console.log(`preview server detached: pid=${child.pid} port=${PORT} log=${OUT}`)
