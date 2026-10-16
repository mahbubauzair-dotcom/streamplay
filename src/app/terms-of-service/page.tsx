import type { Metadata } from "next";
import { LegalPage, LegalRelated } from "@/components/public/legal-page";
import { absoluteUrl } from "@/lib/seo/site";

const PATH = "/terms-of-service/";

export const metadata: Metadata = {
  title: "Terms of Service | StreamPlay",
  description:
    "Read the StreamPlay Terms of Service to understand the conditions for using the website, account responsibilities and applicable service policies.",
  alternates: { canonical: absoluteUrl(PATH) },
  openGraph: {
    title: "Terms of Service | StreamPlay",
    description:
      "The conditions for using the StreamPlay website, account responsibilities and applicable service policies.",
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
