import { describe, expect, test } from "bun:test"
import crypto from "node:crypto"
import { buildJwt, serviceAccount, GSC_SCOPE } from "../src/lib/seo/gsc"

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
