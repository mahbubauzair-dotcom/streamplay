import { NextResponse } from "next/server"
import { getSeriesDetail } from "@/lib/zeo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const numId = Number(id)
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }
  try {
    const detail = getSeriesDetail(numId)
    if (!detail) return NextResponse.json({ error: "Series not found" }, { status: 404 })
    return NextResponse.json(detail)
  } catch {
    return NextResponse.json({ error: "VOD catalog unavailable" }, { status: 503 })
  }
}
