import type { Metadata } from "next";
import { LegalPage, LegalRelated } from "@/components/public/legal-page";
import { absoluteUrl } from "@/lib/seo/site";

const PATH = "/terms-of-service/";

export const metadata: Metadata = {
  title: "Terms of Service — StreamPlay",
  description:
    "StreamPlay terms of service: a free streaming TV aggregator operated by PlayBeat Digital (Private) Limited — no subscriptions, no payments, third-party stream availability.",
  alternates: { canonical: absoluteUrl(PATH) },
  openGraph: {
    title: "Terms of Service — StreamPlay",
    description:
      "A free streaming TV aggregator — no subscriptions, no payments, third-party stream availability.",
    url: absoluteUrl(PATH),
    siteName: "StreamPlay",
    images: [{ url: "/brand/og.jpg", width: 1200, height: 630 }],
    type: "website",
  },
};

export default function TermsOfServicePage() {
  return (
    <LegalPage
      slug="terms"
      path={PATH}
      lede={
        <>
          Effective date: October 14, 2026 · StreamPlay is operated by PlayBeat Digital (Private)
          Limited, Abbottabad, Khyber Pakhtunkhwa, Pakistan.
        </>
      }
      related={<LegalRelated also={[{ href: "/privacy-policy/", label: "Privacy Policy" }]} />}
    />
  );
}
