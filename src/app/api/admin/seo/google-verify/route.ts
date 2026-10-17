import { NextRequest, NextResponse } from "next/server";
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth";
import { deleteSetting, getSetting, setSetting } from "@/lib/seo/store";
import { invalidateOverrideCache } from "@/lib/seo/effective-metadata";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Google site-verification file serving (spec Part 5).
 *
 * GET (PUBLIC — Google's crawler must fetch it anonymously):
 *   /google<TOKEN>.html (rewritten here by next.config) → serves the exact
 *   line Google expects for a token the owner saved in the SEO panel.
 *   Only the strict filename shape reaches this route; the body is always
 *   the fixed verification line built from the validated name — this route
 *   can never serve arbitrary content.
 *
 * POST / DELETE (admin only): save / remove the token file name
 *   (seo_settings key `google_site_verification`).
 *
 * Saving a token file does NOT prove ownership — it only enables the
 * URL-prefix verification flow; Google decides.
 */

const FILE_RE = /^google[a-zA-Z0-9_-]+\.html$/

export async function GET(req: NextRequest) {
  const file = req.nextUrl.searchParams.get("file") ?? "";
  if (!FILE_RE.test(file)) {
    return new NextResponse("not found", { status: 404 });
  }
  const stored = await getSetting("google_site_verification");
  if (stored !== file) {
    return new NextResponse("not found", { status: 404 });
  }
  return new NextResponse(`google-site-verification: ${file}`, {
    status: 200,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  // Site-verification is a global SEO setting — super admin only.
  const authz = await verifyAdmin(req, "super_admin")
  if (!authz.ok) return adminAuthzError(authz);
  let body: { file?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const file = (body.file ?? "").trim();
  if (!FILE_RE.test(file)) {
    return NextResponse.json(
      { error: "file must look like google<token>.html — copy the exact filename Google shows in the verification dialog" },
      { status: 400 }
    );
  }
  const ok = await setSetting("google_site_verification", file);
  if (!ok) {
    return NextResponse.json(
      { error: "settings storage unavailable — run supabase/schema-seo-metadata.sql first" },
      { status: 503 }
    );
  }
  invalidateOverrideCache();
  return NextResponse.json({
    ok: true,
    url: `${new URL(req.url).origin}/${file}`,
    note:
      "Token file is now served for URL-prefix verification. Saving it is not proof of verified ownership — click Verify in Search Console. DNS TXT records remain the way to verify Domain (sc-domain) properties.",
  });
}

export async function DELETE(req: NextRequest) {
  // Removing the verification token is a global SEO setting — super admin only.
  const authz = await verifyAdmin(req, "super_admin")
  if (!authz.ok) return adminAuthzError(authz);
  const ok = await deleteSetting("google_site_verification");
  if (!ok) return NextResponse.json({ error: "settings storage unavailable" }, { status: 503 });
  invalidateOverrideCache();
  return NextResponse.json({ ok: true });
}
