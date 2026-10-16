import type { Metadata } from "next";
import { LegalPage, LegalRelated } from "@/components/public/legal-page";
import { absoluteUrl } from "@/lib/seo/site";

const PATH = "/privacy-policy/";

export const metadata: Metadata = {
  title: "Privacy Policy | StreamPlay",
  description:
    "Read StreamPlay's Privacy Policy to learn how personal information is collected, used and handled, and how to contact us with privacy questions.",
  alternates: { canonical: absoluteUrl(PATH) },
  openGraph: {
    title: "Privacy Policy | StreamPlay",
    description:
      "How StreamPlay collects, uses and handles personal information, and how to contact us with privacy questions.",
    url: absoluteUrl(PATH),
    siteName: "StreamPlay",
    images: [{ url: "/brand/og.jpg", width: 1200, height: 630 }],
    type: "website",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      slug="privacy"
      path={PATH}
      lede={
        <>
          Effective date: October 14, 2026 · StreamPlay is operated by PlayBeat Digital (Private)
          Limited, Abbottabad, Khyber Pakhtunkhwa, Pakistan.
        </>
      }
      related={<LegalRelated also={[{ href: "/terms-of-service/", label: "Terms of Service" }]} />}
    />
  );
}
