import { NextResponse } from "next/server"
import { getMeta } from "@/lib/catalog"

export const dynamic = "force-static"

export async function GET() {
  return NextResponse.json(getMeta(), {
    headers: { "Cache-Control": "public, max-age=3600" },
  })
}
