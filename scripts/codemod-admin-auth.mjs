#!/usr/bin/env node
/**
 * Codemod: convert legacy `adminTokenOk(req)` Bearer-token guards to the
 * Supabase admin_roles gate (`requireAdmin`) across the uniform admin API
 * routes. gsc/google-verify/streams are handled manually (mixed roles /
 * custom logic) and are intentionally NOT in this list.
 */
import { readFileSync, writeFileSync } from "node:fs"

const files = [
  "src/app/api/admin/iptv/route.ts",
  "src/app/api/admin/seo/pagespeed/route.ts",
  "src/app/api/admin/seo/scan/route.ts",
  "src/app/api/admin/seo/scans/route.ts",
  "src/app/api/admin/seo/metadata-versions/route.ts",
  "src/app/api/admin/seo/issue-history/route.ts",
  "src/app/api/admin/seo/gsc/sitemaps/route.ts",
  "src/app/api/admin/seo/metadata-manifest/route.ts",
  "src/app/api/admin/seo/gsc/properties/route.ts",
  "src/app/api/admin/seo/gsc/report/route.ts",
  "src/app/api/admin/seo/metadata/route.ts",
  "src/app/api/admin/seo/metadata/bulk/route.ts",
]

let totalGuards = 0
for (const f of files) {
  let src = readFileSync(f, "utf8")
  const before = src

  // 1. import line: swap adminTokenOk/adminUnauthorized for requireAdmin,
  //    keep selfOrigin and the file's semicolon style.
  src = src.replace(
    /import \{ adminTokenOk, adminUnauthorized(, selfOrigin)? \} from "@\/lib\/admin-auth"(;?)/,
    (_m, selfOrigin, semi) =>
      `import { requireAdmin${selfOrigin ?? ""} } from "@/lib/admin-auth"${semi ?? ""}`
  )

  // 2. guard lines (with or without trailing semicolon) → async gate.
  src = src.replace(
    /[ \t]*if \(!adminTokenOk\(req\)\) return adminUnauthorized\(\);?/g,
    (m) => {
      totalGuards++
      const semi = m.trimEnd().endsWith(";") ? ";" : ""
      return (
        `  const gate = await requireAdmin(req)${semi}\n` +
        `  if (!gate.ok) return gate.response${semi}`
      )
    }
  )

  if (src === before) {
    console.error(`NO CHANGES: ${f}`)
    process.exitCode = 1
  } else {
    writeFileSync(f, src)
    console.log(`ok: ${f}`)
  }
}
console.log(`guards converted: ${totalGuards}`)
