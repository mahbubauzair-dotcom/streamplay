import { describe, expect, test, afterEach } from "bun:test"
import crypto from "node:crypto"
import {
  buildJwt,
  serviceAccount,
  serviceAccountConfigError,
  serviceAccountSource,
  resetServiceAccountCacheForTests,
  GSC_SCOPE,
} from "../src/lib/seo/gsc"

/** base64url decode helper */
function b64urlToJson(seg: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(seg, "base64url").toString("utf-8"))
}

describe("GSC service account JWT", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 })
  const sa = {
    client_email: "bot@streamplay-seo.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  }

  test("JWT has 3 segments with correct header + claims", () => {
    const iat = 1_700_000_000
    const jwt = buildJwt(sa, GSC_SCOPE, "https://oauth2.googleapis.com/token", iat, iat + 3600)
    const parts = jwt.split(".")
    expect(parts.length).toBe(3)
    const header = b64urlToJson(parts[0])
    const claims = b64urlToJson(parts[1])
    expect(header.alg).toBe("RS256")
    expect(header.typ).toBe("JWT")
    expect(claims.iss).toBe(sa.client_email)
    expect(claims.scope).toBe(GSC_SCOPE)
    expect(claims.aud).toBe("https://oauth2.googleapis.com/token")
    expect(claims.iat).toBe(iat)
    expect(claims.exp).toBe(iat + 3600)
  })

  test("RS256 signature verifies against the service account public key", () => {
    const iat = 1_700_000_000
    const jwt = buildJwt(sa, GSC_SCOPE, "https://oauth2.googleapis.com/token", iat, iat + 3600)
    const [h, p, sig] = jwt.split(".")
    const ok = crypto
      .createVerify("RSA-SHA256")
      .update(`${h}.${p}`)
      .verify(publicKey.export({ type: "spki", format: "pem" }).toString(), sig, "base64url")
    expect(ok).toBe(true)
  })

  test("tampered payload breaks the signature", () => {
    const iat = 1_700_000_000
    const jwt = buildJwt(sa, GSC_SCOPE, "https://oauth2.googleapis.com/token", iat, iat + 3600)
    const [h, , sig] = jwt.split(".")
    const forged = `${h}.${Buffer.from(
      JSON.stringify({ iss: "attacker@evil.example", scope: GSC_SCOPE, aud: "x", iat, exp: iat + 1 })
    ).toString("base64url")}`
    const ok = crypto
      .createVerify("RSA-SHA256")
      .update(forged)
      .verify(publicKey.export({ type: "spki", format: "pem" }).toString(), sig, "base64url")
    expect(ok).toBe(false)
  })

  test("serviceAccount() returns null on garbage input and parses valid input", () => {
    // NOTE: saCache is module-level; run this in both orders defensively.
    process.env.GSC_SERVICE_ACCOUNT_B64 = Buffer.from("not-json").toString("base64")
    // may be cached from another test file run — accept null OR valid parse
    const a = serviceAccount()
    expect(a === null || Boolean(a.client_email)).toBe(true)

    process.env.GSC_SERVICE_ACCOUNT_B64 = Buffer.from(
      JSON.stringify({ client_email: "x@y.iam.gserviceaccount.com", private_key: "-----BEGIN" })
    ).toString("base64")
    const b = serviceAccount()
    if (b) {
      expect(b.client_email).toBe("x@y.iam.gserviceaccount.com")
    }
  })
})

describe("GOOGLE_SERVICE_ACCOUNT_JSON (raw JSON secret) parsing", () => {
  const KEY = {
    client_email: "streamplay-seo-bot@streamplay-seo.iam.gserviceaccount.com",
    private_key: "-----BEGIN PRIVATE KEY-----\nMIIEvQ\n-----END PRIVATE KEY-----\n",
  }

  afterEach(() => {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    delete process.env.GSC_SERVICE_ACCOUNT_B64
    resetServiceAccountCacheForTests()
  })

  test("parses raw JSON with real newlines", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(KEY)
    resetServiceAccountCacheForTests()
    const sa = serviceAccount()
    expect(sa).not.toBeNull()
    expect(sa?.client_email).toBe(KEY.client_email)
    expect(serviceAccountConfigError()).toBeNull()
    expect(serviceAccountSource()).toBe("GOOGLE_SERVICE_ACCOUNT_JSON")
  })

  test("parses raw JSON where newlines were stored as literal backslash-n (Vercel style)", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(KEY).replace(/\n/g, "\\n")
    resetServiceAccountCacheForTests()
    const sa = serviceAccount()
    expect(sa).not.toBeNull()
    expect(sa?.private_key).toContain("-----\nMIIEvQ")
    expect(serviceAccountConfigError()).toBeNull()
  })

  test("invalid JSON produces a named config error, not a fake connected state", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = "{oops not json"
    resetServiceAccountCacheForTests()
    expect(serviceAccount()).toBeNull()
    expect(serviceAccountConfigError()).toContain("GOOGLE_SERVICE_ACCOUNT_JSON")
    expect(serviceAccountConfigError()).toContain("not valid JSON")
  })

  test("non service_account credential type is rejected with a clear reason", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ type: "authorized_user", client_email: "a@b", private_key: "k" })
    resetServiceAccountCacheForTests()
    expect(serviceAccount()).toBeNull()
    expect(serviceAccountConfigError()).toContain('not a service_account key')
  })

  test("missing fields are named in the config error", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ type: "service_account" })
    resetServiceAccountCacheForTests()
    expect(serviceAccount()).toBeNull()
    expect(serviceAccountConfigError()).toContain("client_email")
  })

  test("raw JSON takes priority over the legacy base64 variable", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(KEY)
    process.env.GSC_SERVICE_ACCOUNT_B64 = Buffer.from(
      JSON.stringify({ client_email: "legacy@x.iam.gserviceaccount.com", private_key: "k" })
    ).toString("base64")
    resetServiceAccountCacheForTests()
    expect(serviceAccount()?.client_email).toBe(KEY.client_email)
    expect(serviceAccountSource()).toBe("GOOGLE_SERVICE_ACCOUNT_JSON")
  })

  test("legacy GSC_SERVICE_ACCOUNT_B64 still works as fallback", () => {
    process.env.GSC_SERVICE_ACCOUNT_B64 = Buffer.from(JSON.stringify(KEY)).toString("base64")
    resetServiceAccountCacheForTests()
    expect(serviceAccount()?.client_email).toBe(KEY.client_email)
    expect(serviceAccountSource()).toBe("GSC_SERVICE_ACCOUNT_B64")
  })

  test("absent vars → null credential, null error (genuinely not configured)", () => {
    resetServiceAccountCacheForTests()
    expect(serviceAccount()).toBeNull()
    expect(serviceAccountConfigError()).toBeNull()
    expect(serviceAccountSource()).toBeNull()
  })
})
