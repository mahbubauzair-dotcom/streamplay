import { NextResponse } from "next/server"
import { getChannelFull } from "@/lib/catalog"

export const dynamic = "force-dynamic"

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const channel = getChannelFull(decodeURIComponent(id))
  if (!channel) {
    return NextResponse.json({ error: "Channel not found" }, { status: 404 })
  }
  return NextResponse.json(channel)
}
