#!/usr/bin/env node
/**
 * Scope the vendored StreamPlay Bootstrap admin CSS to the .sp-admin subtree.
 *
 * Why: the theme is a full Bootstrap build whose top-level selectors
 * (:root, body, .card, .table, .main, .form-control…) would leak into the
 * public pages once the admin CSS chunk is loaded in a session. Prefixing
 * every selector with `.sp-admin ` confines the entire theme to the admin
 * layout wrapper — public pages are untouched.
 *
 * Transform (minified CSS, no strings containing braces):
 *   - top-level and @media-inner rule selectors → prefixed
 *   - `:root` → `.sp-admin`
 *   - `html` / `body` parts → `.sp-admin`
 *   - `[data-bs-theme=dark]` etc. → `.sp-admin[data-bs-theme=dark]`
 *   - @keyframes / @font-face / @charset blocks → left untouched
 *   - @media blocks → recurse into inner rules
 *
 * Idempotent: writes src/app/admin/*.scoped.css from the source files.
 */
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const adminDir = path.join(here, "..", "src", "app", "admin")
const PREFIX = ".sp-admin"

function prefixSelector(sel) {
  return sel
    .split(",")
    .map((s) => {
      let part = s.trim()
      if (part.startsWith(":root")) part = PREFIX + part.slice(":root".length)
      else if (part === "html" || part === "body" || part === "html,body" || part === "body,html") part = PREFIX
      else if (/^(html|body)([ >:\[.,~+*]|$)/.test(part)) part = part.replace(/^(html|body)/, PREFIX)
      else if (part.startsWith("[data-bs-theme")) part = PREFIX + part
      else if (part.startsWith("*")) part = PREFIX + " " + part
      else if (part.startsWith("@")) part = part // at-rule leftover, keep
      else part = `${PREFIX} ${part}`
      return part
    })
    .join(",")
}

function transform(css) {
  let out = ""
  let i = 0
  const n = css.length

  const readBlock = (start) => {
    // returns index just past the matching close brace
    let depth = 0
    let j = start
    for (; j < n; j++) {
      const c = css[j]
      if (c === "{") depth++
      else if (c === "}") {
        depth--
        if (depth === 0) return j + 1
      }
    }
    return n
  }

  while (i < n) {
    // copy anything until a selector/at-rule starts
    if (css.startsWith("@", i)) {
      const brace = css.indexOf("{", i)
      const at = css.slice(i, brace).trim()
      if (at.startsWith("@keyframes") || at.startsWith("@font-face") || at.startsWith("@charset") || at.startsWith("@import")) {
        const end = readBlock(brace)
        out += css.slice(i, end)
        i = end
        continue
      }
      if (at.startsWith("@media") || at.startsWith("@supports")) {
        const end = readBlock(brace)
        const inner = css.slice(brace + 1, end - 1)
        out += at + "{" + transform(inner) + "}"
        i = end
        continue
      }
      // unknown at-rule without block (e.g. @layer decl) — copy raw
      const end = readBlock(brace)
      out += css.slice(i, end)
      i = end
      continue
    }

    // plain rule: selector up to '{'
    const brace = css.indexOf("{", i)
    if (brace === -1) {
      out += css.slice(i)
      break
    }
    const sel = css.slice(i, brace)
    const end = readBlock(brace)
    // declaration block (contains ';' before nested '{' only in nesting mode — CSS here is flat)
    out += prefixSelector(sel) + css.slice(brace, end)
    i = end
  }
  return out
}

for (const file of ["streamplay-theme.css", "streamplay-admin.css"]) {
  const src = readFileSync(path.join(adminDir, file), "utf8")
  const scoped = transform(src)
  const outFile = file.replace(".css", ".scoped.css")
  writeFileSync(path.join(adminDir, outFile), `/* AUTO-SCOPED to .sp-admin — regenerate with scripts/scope-admin-css.mjs. Source: ${file} */\n` + scoped)
  console.log(`scoped ${file} → ${outFile} (${(src.length / 1024).toFixed(0)}KB → ${(scoped.length / 1024).toFixed(0)}KB)`)
}
