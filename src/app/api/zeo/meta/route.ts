import { NextResponse } from "next/server"
import { getZeoMeta } from "@/lib/zeo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  try {
    return NextResponse.json(getZeoMeta(), {
      headers: {
        // counts change only when the dataset is rebuilt (daily sync), so a
        // short edge TTL is safe and absorbs homepage traffic
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    })
  } catch {
    return NextResponse.json({ error: "VOD catalog unavailable" }, { status: 503 })
  }
}
