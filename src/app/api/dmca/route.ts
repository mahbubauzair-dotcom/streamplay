import { NextRequest, NextResponse } from "next/server"
import { createHash } from "crypto"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * DMCA / takedown report intake — backs the public footer form.
 *
 * Validated server-side, honeypot-protected, lightly rate-limited, and
 * stored in Supabase (dmca_reports). The site owner reads reports in the
 * Supabase dashboard or via the admin panel; the published policy promises
 * a response to the reporter's email.
 */

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY

const WINDOW_MS = 60 * 60 * 1000
const MAX_PER_WINDOW = 5

const globalForDmca = globalThis as unknown as {
  __dmcaHits?: { windowStart: number; count: number; ip: string }[]
}

function rateLimited(ip: string): boolean {
  const store = (globalForDmca.__dmcaHits ??= [])
  const now = Date.now()
  // prune
  while (store.length && now - store[0].windowStart > WINDOW_MS) store.shift()
  const hits = store.filter((h) => h.ip === ip).length
  return hits >= MAX_PER_WINDOW
}

function recordHit(ip: string) {
  globalForDmca.__dmcaHits!.push({ windowStart: Date.now(), count: 1, ip })
}

function ipHash(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? ""
  return createHash("sha256").update(`dmca:${fwd}`).digest("hex").slice(0, 24)
}

export async function POST(req: NextRequest) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return NextResponse.json(
      { error: "Storage is not configured yet. Please email admin@playbeatdigital.store instead." },
      { status: 503 }
    )
  }

  let body: {
    ownerName?: string
    email?: string
    contentRef?: string
    proof?: string
    signature?: string
    website?: string // honeypot — must stay empty
  }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Invalid submission." }, { status: 400 })
  }

  if (body.website) {
    // bots fill the honeypot; pretend success so they move on
    return NextResponse.json({ ok: true })
  }

  const ownerName = body.ownerName?.trim() ?? ""
  const email = body.email?.trim() ?? ""
  const contentRef = body.contentRef?.trim() ?? ""
  const proof = body.proof?.trim() ?? ""
  const signature = body.signature?.trim() ?? ""

  const errors: Record<string, string> = {}
  if (ownerName.length < 2) errors.ownerName = "Required"
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Valid email required"
  if (contentRef.length < 4) errors.contentRef = "Tell us which stream or channel"
  if (signature.length < 2) errors.signature = "Typing your name acts as the digital signature"
  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ errors }, { status: 422 })
  }

  const ip = ipHash(req)
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many reports from this network. Email admin@playbeatdigital.store if urgent." },
      { status: 429 }
    )
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/dmca_reports`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${SUPABASE_ANON_KEY!}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        owner_name: ownerName.slice(0, 200),
        email: email.slice(0, 200),
        content_ref: contentRef.slice(0, 1000),
        proof: proof.slice(0, 4000) || null,
        signature: signature.slice(0, 200),
        user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300) || null,
        ip_hash: ip,
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`dmca insert ${res.status}`)
  } catch {
    return NextResponse.json(
      { error: "Could not store the report right now. Please email admin@playbeatdigital.store." },
      { status: 502 }
    )
  }

  recordHit(ip)
  return NextResponse.json({ ok: true })
}
