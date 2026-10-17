import { NextRequest, NextResponse } from "next/server";
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth";
import { listSites } from "@/lib/seo/gsc";
import { getSetting } from "@/lib/seo/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/admin/seo/gsc/properties — REAL authorized-property discovery.
 * Returns every property the connected credential can see (URL-prefix AND
 * sc-domain kinds) plus which one is currently selected. No invented
 * properties; empty list + honest state when Google returns none.
 */
export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  const res = await listSites();
  if (!res.ok) return NextResponse.json({ state: res.state, sites: [] });

  const selected = (await getSetting("gsc_property")) ?? null;
  return NextResponse.json({
    state: { status: "connected" },
    sites: res.sites,
    selectedProperty: selected,
    note:
      res.sites.length === 0
        ? "Google returned no properties for this credential — add the credential email as a user (Owner recommended) on the Search Console property, then refresh."
        : null,
  });
}
