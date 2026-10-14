// Diagnostic: replicate the provider fetch chain hop-by-hop in node,
// printing exactly what each hop returns (status / location / error).
const BASE = process.env.STREAMPLAY_PROVIDER_BASE_URL || ""
if (!BASE) {
  console.error("set STREAMPLAY_PROVIDER_BASE_URL (and a line's USER/PASS) to run this diagnostic")
  process.exit(1)
}
const USER = process.env.STREAMPLAY_LINE_2_USER
const PASS = process.env.STREAMPLAY_LINE_2_PASS
const SID = process.argv[2] || "522159"

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 VLC/3.0.20"

async function hop(url, timeoutMs) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  const started = Date.now()
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "*/*" },
      redirect: "manual",
      signal: ctrl.signal,
      cache: "no-store",
    })
    clearTimeout(t)
    const loc = res.headers.get("location")
    console.log(`hop ${Date.now() - started}ms: ${res.status} ${res.headers.get("content-type") ?? ""} loc=${loc ? loc.slice(0, 90) + "..." : "-"} server=${res.headers.get("server") ?? "-"}`)
    return { res, loc }
  } catch (e) {
    clearTimeout(t)
    console.log(`hop FAILED after ${Date.now() - started}ms: ${e.name}: ${e.message} cause=${String(e.cause ?? "").slice(0, 200)}`)
    return { res: null, loc: null }
  }
}

async function main() {
  const first = `${BASE}/live/${USER}/${PASS}/${SID}.m3u8`
  console.log("hop0:", first.replace(USER, "***").replace(PASS, "***"))
  let url = first
  for (let i = 0; i < 5; i++) {
    const { res, loc } = await hop(url, 9000)
    if (!res) break
    if (res.status >= 300 && res.status < 400 && loc) {
      url = new URL(loc, url).toString()
      console.log("  -> following to:", url.replace(/\?.*$/, "").slice(0, 100))
      continue
    }
    const text = await res.text().catch(() => "")
    console.log("final body head:", JSON.stringify(text.slice(0, 220)))
    console.log("final url:", url.replace(/\/[^/]*(token|auth)[^/]*/i, "/***").slice(0, 120))
    break
  }
}

main()
