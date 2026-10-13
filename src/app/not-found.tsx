import Link from "next/link";
import { PublicShell } from "@/components/public/public-shell";

export default function NotFound() {
  return (
    <PublicShell>
      <div className="mx-auto flex max-w-[720px] flex-col items-start px-5 py-24 md:px-12">
        <p className="font-mono text-xs uppercase tracking-widest text-[#ff567a]">404 — Not found</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">This page doesn’t exist</h1>
        <p className="mt-4 text-sm leading-relaxed text-white/60">
          The page you requested is not part of the StreamPlay catalog. It may have been removed,
          or the address may be mistyped.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/"
            className="rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-6 py-3 text-sm font-semibold text-white transition-transform hover:scale-[1.03]"
          >
            Go to the homepage
          </Link>
          <Link
            href="/live-tv/"
            className="rounded-full border border-white/15 px-6 py-3 text-sm font-medium text-white/80 transition-colors hover:border-white/40 hover:text-white"
          >
            Browse live TV
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
