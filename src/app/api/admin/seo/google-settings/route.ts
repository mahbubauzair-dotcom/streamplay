import { NextRequest, NextResponse } from "next/server";
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth";
import { setSetting, deleteSetting } from "@/lib/seo/store";
import {
  GOOGLE_SETTING_KEYS,
  resolveGoogleCredentials,
  maskCredential,
  validateGoogleCredential,
} from "@/lib/seo/google-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Google API credential management (SEO Center → Settings).
 *
 * GET  /api/admin/seo/google-settings
 *   Admin-only status probe. NEVER returns credential values — only per-field
 *   { configured, source, masked } plus where the value would come from.
 *
 * POST /api/admin/seo/google-settings   (super_admin ONLY)
 *   Body: { googleApiKey?, googleClientId?, googleSecret? }
 *   - field absent  → untouched
 *   - field ""      → clears the stored (database) value; environment
 *                     fallback (if any) takes over again
 *   - field value   → validates the shape, then stores server-side
 *
 * StreamPlay does not provide keys — this stores the OWNER'S OWN credentials
 * ("your keys, your control"). Responses never echo the full values.
 */

interface PublicCred {
  configured: boolean;
  source: "database" | "environment" | null;
  masked: string | null;
}

function toPublic(c: { value: string | null; source: "database" | "environment" | null }): PublicCred {
  return { configured: c.value != null, source: c.source, masked: maskCredential(c.value) };
}

export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req, "admin");
  if (!authz.ok) return adminAuthzError(authz);

  const creds = await resolveGoogleCredentials();
  return NextResponse.json({
    apiKey: toPublic(creds.apiKey),
    clientId: toPublic(creds.clientId),
    clientSecret: toPublic(creds.clientSecret),
    storeAvailable: creds.storeAvailable,
    usage: {
      apiKey: "PageSpeed Insights API (SEO Center → Audit → PSI) — optional",
      oauth: "Google Search Console connect flow (super admin)",
    },
  });
}

export async function POST(req: NextRequest) {
  // Credential management is a super-admin operation (spec Part 8).
  const authz = await verifyAdmin(req, "super_admin");
  if (!authz.ok) return adminAuthzError(authz);

  let body: { googleApiKey?: unknown; googleClientId?: unknown; googleSecret?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const updates: { key: string; value: string | null }[] = [];
  const errors: string[] = [];

  const plan = (
    field: "apiKey" | "clientId" | "clientSecret",
    raw: unknown,
    key: string
  ) => {
    if (raw === undefined) return; // untouched
    const v = validateGoogleCredential(field, raw);
    if (!v.ok) {
      errors.push(v.error);
      return;
    }
    updates.push({ key, value: v.value }); // null = clear
  };

  plan("apiKey", body.googleApiKey, GOOGLE_SETTING_KEYS.apiKey);
  plan("clientId", body.googleClientId, GOOGLE_SETTING_KEYS.clientId);
  plan("clientSecret", body.googleSecret, GOOGLE_SETTING_KEYS.clientSecret);

  if (errors.length > 0) return NextResponse.json({ error: errors.join(" · ") }, { status: 400 });
  if (updates.length === 0) {
    return NextResponse.json({ error: "nothing to update — send googleApiKey, googleClientId and/or googleSecret" }, { status: 400 });
  }

  let saved = 0;
  for (const u of updates) {
    const ok = u.value === null ? await deleteSetting(u.key) : await setSetting(u.key, u.value);
    if (ok) saved += 1;
  }
  if (saved !== updates.length) {
    return NextResponse.json(
      { error: "storage unavailable — run the SEO schema SQL in Supabase (seo_settings table) and retry" },
      { status: 503 }
    );
  }

  const creds = await resolveGoogleCredentials();
  return NextResponse.json({
    saved: true,
    apiKey: toPublic(creds.apiKey),
    clientId: toPublic(creds.clientId),
    clientSecret: toPublic(creds.clientSecret),
    storeAvailable: creds.storeAvailable,
  });
}
