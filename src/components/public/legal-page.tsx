import Link from "next/link";
import type { ReactNode } from "react";
import { PublicShell, PageIntro } from "@/components/public/public-shell";
import { LEGAL_DRAFTS } from "@/lib/legal-drafts";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

/**
 * Shared renderer for the public, crawlable legal pages. Content comes
 * verbatim from src/lib/legal-drafts.ts — the owner-verified published
 * policies (same text the in-app footer dialogs show). No fabrication:
 * adding a page here requires a LegalDrafts entry to already exist.
 */
export function LegalPage({
  slug,
  path,
  lede,
  related,
}: {
  slug: string;
  path: string;
  lede: ReactNode;
  related?: ReactNode;
}) {
  const draft = LEGAL_DRAFTS[slug];
  if (!draft) throw new Error(`LegalPage: no draft for slug "${slug}"`);

  return (
    <PublicShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdScript(
          breadcrumbLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: draft.title, url: absoluteUrl(path) },
          ])
        )}
      />
      <PageIntro
        h1={draft.title}
        crumbs={[
          { name: "Home", href: "/" },
          { name: draft.title, href: path },
        ]}
        lede={lede}
      />
      <article className="mx-auto max-w-[1360px] px-5 pb-16 pt-8 md:px-12">
        <div className="max-w-[760px] space-y-7">
          {draft.sections.map((s, i) => {
            const paras = Array.isArray(s.p) ? s.p : s.p ? [s.p] : [];
            return (
              <section key={i} className="scroll-mt-24">
                {s.h && <h2 className="text-[17px] font-bold leading-snug text-white/95">{s.h}</h2>}
                {paras.map((t, j) => (
                  <p key={j} className={`text-sm leading-[1.8] text-white/65 ${j === 0 ? "mt-2" : "mt-3"}`}>
                    {t}
                  </p>
                ))}
                {s.list && s.list.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-[1.8] text-white/65">
                    {s.list.map((t, j) => (
                      <li key={j}>{t}</li>
                    ))}
                  </ul>
                )}
              {s.links && s.links.length > 0 && (
                <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                  {s.links.map((l) =>
                    l.href.startsWith("mailto:") ? (
                      <a
                        key={l.href}
                        href={l.href}
                        className="text-sm font-medium text-[#E5093A] underline underline-offset-2 hover:text-[#ff2e57]"
                      >
                        {l.label}
                      </a>
                    ) : (
                      <a
                        key={l.href}
                        href={l.href}
                        className="text-sm font-medium text-[#E5093A] underline underline-offset-2 hover:text-[#ff2e57]"
                      >
                        {l.label}
                      </a>
                    )
                  )}
                </p>
              )}
              </section>
            );
          })}
        </div>
        {related && (
          <div className="mt-10 max-w-[760px] border-t border-white/10 pt-5 text-xs leading-relaxed text-white/45">
            {related}
          </div>
        )}
      </article>
    </PublicShell>
  );
}

/** Standard cross-link block shared by the legal pages. */
export function LegalRelated({ also }: { also: { href: string; label: string }[] }) {
  return (
    <p>
      Related:{" "}
      {also.map((a, i) => (
        <span key={a.href}>
          {i > 0 && " · "}
          <Link href={a.href} className="underline underline-offset-2 hover:text-white/70">
            {a.label}
          </Link>
        </span>
      ))}
      {" · "}The Refund, Cookie, Copyright/DMCA, Content and Compliance policies are published in
      the StreamPlay app under Footer → Legal.
    </p>
  );
}
