import { NextResponse } from "next/server"
import { getZeoMeta } from "@/lib/zeo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  try {
    return NextResponse.json(getZeoMeta())
  } catch {
    return NextResponse.json({ error: "VOD catalog unavailable" }, { status: 503 })
  }
}
