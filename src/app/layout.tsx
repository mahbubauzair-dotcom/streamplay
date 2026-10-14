import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { PwaRegister } from "@/components/tv/pwa-register";
import { MobileBottomNav } from "@/components/navigation/MobileBottomNav";
import { absoluteUrl } from "@/lib/seo/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const poppins = localFont({
  src: [
    { path: "../fonts/Poppins-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../fonts/Poppins-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-poppins",
  display: "swap",
});

// Resolve the public base URL across environments: explicit env var wins,
// then Vercel's auto-injected VERCEL_URL, then localhost for local dev.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "StreamPlay – Discover Movies, Series & Live TV",
  description:
    "Discover movies, TV series and live TV channels on StreamPlay. Browse the catalog, explore genres and find details about available entertainment.",
  // NOTE: the root canonical is NOT set via alternates here — Next's metadata
  // normalizer strips the trailing slash from the bare-origin URL, producing
  // "https://…" instead of the required "https://…/" form. The root layout
  // below renders the canonical <link> explicitly (React hoists it to head).
  keywords: ["StreamPlay", "IPTV", "free TV", "live channels", "streaming", "iptv-org", "Free-TV"],
  icons: {
    icon: [
      { url: "/brand/favicon.ico", sizes: "48x32" },
      { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/brand/apple-touch-icon.png",
  },
  openGraph: {
    title: "StreamPlay – Discover Movies, Series & Live TV",
    description:
      "Discover movies, TV series and live TV channels on StreamPlay. Browse the catalog, explore genres and find details about available entertainment.",
    url: absoluteUrl("/"),
    siteName: "StreamPlay",
    images: [{ url: "/brand/og.jpg", width: 1200, height: 630 }],
    type: "website",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "StreamPlay",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0f17",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${poppins.variable} antialiased bg-background text-foreground min-h-screen flex flex-col`}
      >
        {children}
        {/* Mobile bottom bar for the public pages. Self-hides on SPA paths,
            which render their own in-app bar — no double navigation. */}
        <MobileBottomNav />
        <Toaster position="bottom-right" />
        <PwaRegister />
      </body>
    </html>
  );
}
