#!/usr/bin/env node
/** Probe the uploaded GCP service account against the real Search Console API. */
import crypto from "node:crypto"
import fs from "node:fs"

const keyPath = "/home/z/my-project/upload/streamplay-seo-23ff3990ba32.json"
const sa = JSON.parse(fs.readFileSync(keyPath, "utf-8"))
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly"
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"

const b64url = (s) => Buffer.from(s).toString("base64url")
const now = Math.floor(Date.now() / 1000)
const header = { alg: "RS256", typ: "JWT" }
const claims = { iss: sa.client_email, scope: SCOPE, aud: TOKEN_ENDPOINT, iat: now, exp: now + 3600 }
const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`
const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url")
const jwt = `${unsigned}.${sig}`

const tokenRes = await fetch(TOKEN_ENDPOINT, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
})
const tokenJson = await tokenRes.json()
if (!tokenRes.ok || !tokenJson.access_token) {
  console.log("TOKEN FAIL:", tokenJson.error_description ?? tokenJson)
  process.exit(1)
}
console.log("token: OK (expires_in", tokenJson.expires_in + "s)")

const sites = await fetch("https://searchconsole.googleapis.com/webmasters/v3/sites", {
  headers: { authorization: `Bearer ${tokenJson.access_token}` },
})
const sitesJson = await sites.json()
console.log("sites.list HTTP", sites.status)
if (sites.ok) {
  const entries = sitesJson.siteEntry ?? []
  console.log("properties visible to service account:", entries.length)
  for (const e of entries) console.log(" -", e.siteUrl, "|", e.permissionLevel)
  if (entries.length === 0) {
    console.log("\nACTION NEEDED: add this email as OWNER in GSC:")
    console.log("  " + sa.client_email)
    console.log("  GSC -> Settings -> Users and permissions -> Add user -> Owner")
  }
} else {
  console.log("error:", JSON.stringify(sitesJson).slice(0, 300))
}
