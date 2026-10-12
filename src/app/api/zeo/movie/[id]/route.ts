import { NextResponse } from "next/server"
import { getMovie } from "@/lib/zeo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const numId = Number(id)
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }
  try {
    const movie = getMovie(numId)
    if (!movie) return NextResponse.json({ error: "Movie not found" }, { status: 404 })
    return NextResponse.json(movie, {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=1800",
      },
    })
  } catch {
    return NextResponse.json({ error: "VOD catalog unavailable" }, { status: 503 })
  }
}
