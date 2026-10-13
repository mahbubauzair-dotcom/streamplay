import type { Metadata } from "next";
import { LegalPage, LegalRelated } from "@/components/public/legal-page";
import { absoluteUrl } from "@/lib/seo/site";

const PATH = "/privacy-policy/";

export const metadata: Metadata = {
  title: "Privacy Policy — StreamPlay",
  description:
    "StreamPlay privacy policy: no accounts, no personal profiles, local-only browser storage, no advertising or tracking cookies. Operated by PlayBeat Digital (Private) Limited.",
  alternates: { canonical: absoluteUrl(PATH) },
  openGraph: {
    title: "Privacy Policy — StreamPlay",
    description:
      "No accounts, no personal profiles, local-only browser storage, no advertising or tracking cookies.",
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
          Effective date: October 13, 2026 · StreamPlay is operated by PlayBeat Digital (Private)
          Limited, Abbottabad, Khyber Pakhtunkhwa, Pakistan.
        </>
      }
      related={<LegalRelated also={[{ href: "/terms-of-service/", label: "Terms of Service" }]} />}
    />
  );
}
