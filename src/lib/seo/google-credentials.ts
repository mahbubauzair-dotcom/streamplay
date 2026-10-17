import "server-only";
import { getSetting } from "./store";

/**
 * Google API credentials for the SEO module (spec Part 8 — "your keys, your
 * control"). StreamPlay never ships keys; the OWNER pastes their own in the
 * SEO Center → Settings tab. Storage is the server-side `seo_settings`
 * key/value table (RLS-enabled, service-role writes only) — values are never
 * sent to the browser: every reader gets a MASK and the real status only.
 *
 * Resolution order per field:  database → environment fallback → none.
 *  - Google API key      key `google_api_key`      env PAGESPEED_API_KEY /
 *                                                      PageSpeed_Insights_API
 *  - OAuth client ID     key `google_oauth_client_id`  env GOOGLE_OAUTH_CLIENT_ID
 *  - OAuth client secret key `google_oauth_client_secret` env GOOGLE_OAUTH_CLIENT_SECRET
 *
 * The environment fallback keeps deployments working before the owner saves
 * anything in the UI; a saved DATABASE value always wins.
 */

export const GOOGLE_SETTING_KEYS = {
  apiKey: "google_api_key",
  clientId: "google_oauth_client_id",
  clientSecret: "google_oauth_client_secret",
} as const;

export type CredentialSource = "database" | "environment" | null;

export interface CredentialState {
  /** resolved value (never leaves the server) — null when unconfigured */
  value: string | null;
  source: CredentialSource;
}

export interface GoogleCredentials {
  apiKey: CredentialState;
  clientId: CredentialState;
  clientSecret: CredentialState;
  /** false when the seo_settings table is missing / Supabase env absent */
  storeAvailable: boolean;
}

function envFirst(...names: string[]): CredentialState {
  for (const n of names) {
    const v = process.env[n];
    if (v && v.trim() !== "") return { value: v.trim(), source: "environment" };
  }
  return { value: null, source: null };
}

export async function resolveGoogleCredentials(): Promise<GoogleCredentials> {
  // undefined store => key absent => fall through to environment
  const [dbKey, dbClientId, dbSecret] = await Promise.all([
    getSetting(GOOGLE_SETTING_KEYS.apiKey),
    getSetting(GOOGLE_SETTING_KEYS.clientId),
    getSetting(GOOGLE_SETTING_KEYS.clientSecret),
  ]);
  const storeAvailable = dbKey !== undefined && dbClientId !== undefined && dbSecret !== undefined;

  const pick = (db: string | null | undefined, env: CredentialState): CredentialState => {
    if (db != null && db.trim() !== "") return { value: db.trim(), source: "database" };
    return env;
  };

  return {
    apiKey: pick(dbKey, envFirst("PAGESPEED_API_KEY", "PageSpeed_Insights_API")),
    clientId: pick(dbClientId, envFirst("GOOGLE_OAUTH_CLIENT_ID")),
    clientSecret: pick(dbSecret, envFirst("GOOGLE_OAUTH_CLIENT_SECRET")),
    storeAvailable,
  };
}

// ---------- masking (the ONLY credential shape the browser ever sees) ----------

/** "••••" + last 4 characters, or null when nothing is configured. */
export function maskCredential(value: string | null): string | null {
  if (!value) return null;
  const tail = value.slice(-4);
  return `••••${tail}`;
}

// ---------- validation (owner inputs are validated, never silently mangled) ----------

const API_KEY_RE = /^[A-Za-z0-9_-]{20,255}$/; // Google API keys (typically "AIza…" 39 chars)
const CLIENT_SECRET_RE = /^[A-Za-z0-9_-]{10,255}$/; // "GOCSP-…" and similar opaque secrets
const CLIENT_ID_SUFFIX = ".apps.googleusercontent.com";

export function validateGoogleCredential(
  field: "apiKey" | "clientId" | "clientSecret",
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw == null) return { ok: true, value: null };
  const v = String(raw).trim();
  if (v === "") return { ok: true, value: null }; // empty string = clear the stored value
  if (/\s/.test(v)) return { ok: false, error: "credential contains whitespace — paste it exactly as Google shows it" };
  if (v.length < 10 || v.length > 255) return { ok: false, error: "credential length out of range (10–255 characters)" };
  if (field === "clientId" && !v.endsWith(CLIENT_ID_SUFFIX)) {
    return { ok: false, error: `OAuth client ID must end with ${CLIENT_ID_SUFFIX} (copy it from Google Cloud Console → Credentials)` };
  }
  if (field === "apiKey" && !API_KEY_RE.test(v)) {
    return { ok: false, error: "that does not look like a Google API key (allowed: letters, digits, dash, underscore)" };
  }
  if (field === "clientSecret" && !CLIENT_SECRET_RE.test(v)) {
    return { ok: false, error: "that does not look like an OAuth client secret (allowed: letters, digits, dash, underscore)" };
  }
  return { ok: true, value: v };
}
