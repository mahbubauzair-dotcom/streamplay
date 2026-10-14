"use client"

/**
 * Shared truthful info dialogs (Devices, Notifications, Help, Company, Legal).
 * One host dialog + a tiny module store — any header/footer button opens the
 * same instance. All copy describes ACTUAL product capabilities: no fabricated
 * contacts, registrations, accounts, payments or licenses. Legal pages carry
 * owner-verified entity details (see src/lib/legal-drafts.ts).
 */
import { useEffect, useRef, useState } from "react"
import { create } from "zustand"
import { X } from "lucide-react"
import { LEGAL_DRAFTS } from "@/lib/legal-drafts"
import { useStreamPlay } from "@/lib/store"

interface InfoState {
  key: string | null
  open: (key: string) => void
  close: () => void
}

export const useInfoDialog = create<InfoState>((set) => ({
  key: null,
  open: (key) => set({ key }),
  close: () => set({ key: null }),
}))

/** Programmatic opener for non-react contexts. */
export function openInfo(key: string) {
  useInfoDialog.getState().open(key)
}

type Row = { h?: string; p: string; links?: { label: string; href: string }[] }

const CONTENT: Record<string, { title: string; rows: Row[] }> = {
  notifications: {
    title: "Notifications",
    rows: [
      {
        p: "You're all caught up. There are no notifications to show.",
      },
    ],
  },
  devices: {
    title: "Devices",
    rows: [
      {
        p: "StreamPlay runs in any modern web browser — desktop, tablet and mobile — with no separate native apps required.",
      },
      {
        p: "On supported browsers (Chrome, Edge, Samsung Internet on Android/desktop) you can install StreamPlay as an app directly from the Install App button. On iPhone and iPad, add it from the Safari share menu via “Add to Home Screen”.",
      },
      {
        p: "Playback, favorites and resume positions work the same everywhere; availability of individual channels can vary by region.",
      },
    ],
  },
  help: {
    title: "A little help",
    rows: [
      {
        p: "Use the spotlight hero or the arrow buttons to switch featured titles. Search (⌘K) covers live channels, movies and series; the section rows link straight into each catalogue.",
      },
      {
        p: "Tap the heart on any live channel to save it to My List. Movies and series you start playing appear under Continue Watching with real resume positions — stored only in this browser.",
      },
      {
        p: "The Install App button adds StreamPlay to your device as an app where your browser supports it.",
      },
    ],
  },
  account: {
    title: "Your collection",
    rows: [
      {
        p: "StreamPlay needs no account. Favorites, recently watched channels, playback progress and your list are stored locally in this browser — nothing is uploaded to a server profile.",
      },
      {
        p: "Clearing this browser's site data also clears your favorites, list and resume positions.",
      },
    ],
  },
  plans: {
    title: "Plans & Pricing",
    rows: [
      {
        p: "StreamPlay is free. There are no subscriptions, no payments and no paid tiers on this website.",
      },
    ],
  },
  countries: {
    title: "Supported Countries",
    rows: [
      {
        p: "Channels are aggregated from every corner of the planet, and what plays can depend on your region — some streams are geo-blocked by their broadcasters.",
      },
      {
        p: "Browse the live directory by country to see what is available right now.",
        links: [{ label: "Open the channel directory", href: "#/browse" }],
      },
    ],
  },
  contact: {
    title: "Contact Us",
    rows: [
      {
        p: "For help with playback, channels, the catalog or anything else in the app, write to our support team:",
        links: [{ label: "support@playbeatdigital.store", href: "mailto:support@playbeatdigital.store" }],
      },
      {
        p: "For legal matters — copyright/takedown reports, privacy requests or compliance concerns — use:",
        links: [{ label: "admin@playbeatdigital.store", href: "mailto:admin@playbeatdigital.store" }],
      },
      {
        p: "Postal address: PlayBeat Digital (Private) Limited, House 334, Street 06, Jinnahabad, Abbottabad, Khyber Pakhtunkhwa 22010, Pakistan.",
      },
    ],
  },
  about: {
    title: "About StreamPlay",
    rows: [
      {
        p: "StreamPlay brings free, publicly available television into one cinematic interface: 10,000+ live channels alongside a large on-demand catalogue of movies and series.",
      },
      {
        p: "StreamPlay is operated by PlayBeat Digital (Private) Limited — a private limited company incorporated in Pakistan (SECP Inc. No. 0336349).",
      },
      {
        p: "StreamPlay hosts no content. Live channels are curated from the open-source iptv-org and Free-TV indexes (CC0-licensed data), and on-demand titles are served through the platform's own relays. Availability varies by title and region.",
      },
    ],
  },
  careers: {
    title: "Careers",
    rows: [{ p: "No career listings have been published yet." }],
  },
  press: {
    title: "Press",
    rows: [{ p: "Press information has not been published yet." }],
  },
  partners: {
    title: "Partners",
    rows: [{ p: "Partnership details have not been published yet." }],
  },
  blog: {
    title: "Blog",
    rows: [{ p: "Articles have not been published yet." }],
  },
  brand: {
    title: "Brand Assets",
    rows: [
      {
        p: "The StreamPlay name, logo and interface are part of this product. A public brand-asset download has not been configured yet.",
      },
    ],
  },
}

export function InfoDialogHost() {
  const key = useInfoDialog((s) => s.key)
  const close = useInfoDialog((s) => s.close)
  const setSearchOpen = useStreamPlay((s) => s.setSearchOpen)
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (key && !dlg.open) dlg.showModal()
    if (!key && dlg.open) dlg.close()
  }, [key])

  const legal = key?.startsWith("legal:") ? LEGAL_DRAFTS[key.slice(6)] : null
  const content = key && !key.startsWith("legal:") ? CONTENT[key] : null

  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => {
        // close on backdrop click (the design's behavior)
        if (e.target === ref.current) close()
      }}
      aria-labelledby="sp-info-title"
      className="fixed inset-0 m-auto h-fit max-h-[85vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-white/12 bg-[#12151d] p-6 text-foreground shadow-2xl shadow-black/60 backdrop:bg-black/60 md:p-7"
    >
      {key && (
        <div className="text-sm leading-relaxed">
          <button
            onClick={close}
            aria-label="Close information"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/80 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="h-4 w-4" />
          </button>

          {content && (
            <>
              <h2 id="sp-info-title" className="pr-10 text-xl font-bold tracking-tight">
                {content.title}
              </h2>
              <div className="mt-4 space-y-3.5 text-[13.5px] text-white/75">
                {content.rows.map((row, i) => (
                  <div key={i}>
                    {row.h && <h3 className="mb-1 font-semibold text-white">{row.h}</h3>}
                    <p>{row.p}</p>
                    {row.links && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {row.links.map((l) => (
                          <a
                            key={l.href}
                            href={l.href}
                            className="text-xs font-semibold text-[#ff567a] underline-offset-4 hover:underline"
                          >
                            {l.label} →
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {legal && (
            <>
              <h2 id="sp-info-title" className="pr-10 text-xl font-bold tracking-tight">
                {legal.title}
              </h2>
              <div className="mt-4 space-y-3.5 text-[13.5px] text-white/75">
                {legal.sections.map((row, i) => {
                  const paras = Array.isArray(row.p) ? row.p : row.p ? [row.p] : [];
                  return (
                    <div key={i}>
                      {row.h && <h3 className="mb-1 font-semibold text-white">{row.h}</h3>}
                      {paras.map((t, j) => (
                        <p key={j} className={j > 0 ? "mt-2" : undefined}>
                          {t}
                        </p>
                      ))}
                      {row.list && row.list.length > 0 && (
                        <ul className="mt-1 list-disc space-y-1 pl-5">
                          {row.list.map((t, j) => (
                            <li key={j}>{t}</li>
                          ))}
                        </ul>
                      )}
                      {row.links && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {row.links.map((l) => (
                            <a
                              key={l.href}
                              href={l.href}
                              className="text-xs font-semibold text-[#ff567a] underline-offset-4 hover:underline"
                            >
                              {l.label} →
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {key === "dmca-form" && <DmcaForm onClose={close} />}

          {key === "search" && (
            <>
              <h2 id="sp-info-title" className="pr-10 text-xl font-bold tracking-tight">
                Search
              </h2>
              <p className="mt-4 text-[13.5px] text-white/75">
                Search covers live channels, movies and series.
              </p>
              <button
                onClick={() => {
                  close()
                  setSearchOpen(true)
                }}
                className="mt-4 inline-flex min-h-10 items-center rounded-[7px] bg-[#f0093a] px-4 text-[13px] font-bold text-white hover:bg-[#d30734]"
              >
                Open search
              </button>
            </>
          )}
        </div>
      )}
    </dialog>
  )
}

/**
 * DMCA / takedown request form — matches the published Copyright / Takedown
 * Policy. Submits to /api/dmca (stored in Supabase dmca_reports); the mailto
 * fallback always works even if storage is misconfigured.
 */
function DmcaForm({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle")
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    setState("sending")
    setError(null)
    try {
      const res = await fetch("/api/dmca", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerName: String(fd.get("ownerName") ?? ""),
          email: String(fd.get("email") ?? ""),
          contentRef: String(fd.get("contentRef") ?? ""),
          proof: String(fd.get("proof") ?? ""),
          signature: String(fd.get("signature") ?? ""),
          website: String(fd.get("website") ?? ""), // honeypot
        }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? `Request failed (${res.status})`)
      }
      setState("done")
      form.reset()
    } catch (err) {
      setState("idle")
      setError(err instanceof Error ? err.message : "Something went wrong")
    }
  }

  const field =
    "w-full rounded-lg border border-white/12 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white placeholder:text-white/35 focus:border-[#ff567a]/60 focus:outline-none"

  return (
    <>
      <h2 id="sp-info-title" className="pr-10 text-xl font-bold tracking-tight">
        DMCA / Takedown Request
      </h2>

      {state === "done" ? (
        <div className="mt-5 space-y-3.5 text-[13.5px] text-white/75">
          <p className="rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-3 text-emerald-200">
            <strong className="font-semibold">Report received.</strong> Thank you — our team
            reviews complete reports and acts as described in the Copyright / Takedown Policy.
          </p>
          <button
            onClick={onClose}
            className="inline-flex min-h-10 items-center rounded-[7px] bg-[#f0093a] px-4 text-[13px] font-bold text-white hover:bg-[#d30734]"
          >
            Close
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <p className="text-[12.5px] leading-relaxed text-white/60">
            Reports sent here are reviewed against our{" "}
            <button type="button" onClick={onClose} className="text-[#ff567a] underline-offset-2 hover:underline">
              Copyright / Takedown Policy
            </button>
            . Fields marked * are required.
          </p>
          <div>
            <label htmlFor="dmca-owner" className="mb-1 block text-xs font-semibold text-white">
              Copyright owner name *
            </label>
            <input id="dmca-owner" name="ownerName" required className={field} placeholder="e.g. Jane Doe / ACME Studios" />
          </div>
          <div>
            <label htmlFor="dmca-email" className="mb-1 block text-xs font-semibold text-white">
              Official email *
            </label>
            <input id="dmca-email" name="email" type="email" required className={field} placeholder="you@company.com" />
          </div>
          <div>
            <label htmlFor="dmca-content" className="mb-1 block text-xs font-semibold text-white">
              Infringing stream URL / channel name *
            </label>
            <input
              id="dmca-content"
              name="contentRef"
              required
              className={field}
              placeholder="Channel name or StreamPlay link, e.g. #/watch/CNN.us"
            />
          </div>
          <div>
            <label htmlFor="dmca-proof" className="mb-1 block text-xs font-semibold text-white">
              Proof of ownership <span className="font-normal text-white/45">(links to registration, official site…)</span>
            </label>
            <textarea id="dmca-proof" name="proof" rows={3} className={field} placeholder="Optional but helps us verify faster" />
          </div>
          <div>
            <label htmlFor="dmca-signature" className="mb-1 block text-xs font-semibold text-white">
              Digital signature — type your full name *
            </label>
            <input id="dmca-signature" name="signature" required className={field} placeholder="Your full legal name" />
          </div>
          {/* honeypot — hidden from humans */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
          />
          {error && (
            <p className="rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              {error} — you can also email{" "}
              <a href="mailto:admin@playbeatdigital.store" className="underline">
                admin@playbeatdigital.store
              </a>
            </p>
          )}
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={state === "sending"}
              className="inline-flex min-h-10 items-center rounded-[7px] bg-[#f0093a] px-4 text-[13px] font-bold text-white transition-colors hover:bg-[#d30734] disabled:opacity-60"
            >
              {state === "sending" ? "Sending…" : "Submit report"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-[7px] px-3 text-[13px] text-white/60 hover:text-white"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </>
  )
}
