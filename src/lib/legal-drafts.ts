// StreamPlay legal pages — published policy content with owner-verified details.
//
// Entity facts transcribed from official registration documents supplied by the
// owner and cross-verified against each other (SECP Form-1 certified true copy +
// FBR Taxpayer Registration Certificate):
//   - Legal entity: PlayBeat Digital (Private) Limited
//   - SECP incorporation number (Inc. No.): 0336349 — private limited company
//     under the Companies Act 2017, incorporated 07 May 2026
//   - FBR NTN: J022405 (RTO Abbottabad)
//   - Registered office: House 334, Street 06, Jinnahabad, Abbottabad,
//     Khyber Pakhtunkhwa 22010, Pakistan
//   - Contact emails: admin@playbeatdigital.store (legal / copyright / privacy /
//     compliance), support@playbeatdigital.store (customer support)
//   - Effective date: October 13, 2026 (publication date)
//   - Governing law: Islamic Republic of Pakistan
//
// Honesty rules maintained:
//   - Only registration facts verifiable from the official documents are
//     claimed. No broadcast/streaming license (e.g. PEMRA license) is claimed.
//   - No director personal data (CNIC, personal addresses, phone numbers) is
//     published — company-level records only.
//   - Data practices described match the actual implementation (local-only
//     storage, no accounts, no analytics/ads, anonymous health votes).
//
// October 2026 restructure: the owner supplied formal numbered drafts for the
// Terms of Service and Privacy Policy. Their structure, entity details and
// contact points were adopted verbatim; every factual claim was re-verified
// against the actual implementation before publication. In particular the
// drafts' "optional Google Sign-In / cross-device sync" clause described a
// feature that does not exist, so Section 4 of the Terms and the equivalent
// privacy sections describe the real accountless, local-only model and the
// operator-only Search Console connection instead.

export interface LegalSection {
  h?: string
  /** One paragraph, or an array of paragraphs rendered in order. */
  p?: string | string[]
  /** Optional bullet list rendered after the paragraph(s). */
  list?: string[]
  links?: { label: string; href: string }[]
}

export interface LegalDraft {
  title: string
  sections: LegalSection[]
}

const ENTITY = "PlayBeat Digital (Private) Limited"
const ADDRESS = "House 334, Street 06, Jinnahabad, Abbottabad, Khyber Pakhtunkhwa 22010, Pakistan"
const LEGAL_EMAIL = "admin@playbeatdigital.store"
const SUPPORT_EMAIL = "support@playbeatdigital.store"
const EFFECTIVE = "October 14, 2026"

const mailto = (email: string) => ({ label: email, href: `mailto:${email}` })

export const LEGAL_DRAFTS: Record<string, LegalDraft> = {
  terms: {
    title: "Terms of Service",
    sections: [
      {
        h: "1. Agreement to Terms",
        p: [
          `These Terms of Service ("Terms") constitute a legally binding agreement between you and ${ENTITY} ("we", "us" or "our") concerning your access to and use of the StreamPlay platform and website located at https://stream.playbeatdigital.store ("StreamPlay" or the "Service").`,
          "By accessing or using StreamPlay, you agree that you have read, understood and agreed to be bound by these Terms. If you do not agree with all of these Terms, you are expressly prohibited from using the Service and must discontinue use immediately.",
        ],
      },
      {
        h: "2. Operating Entity Information",
        p: [
          "StreamPlay is owned and operated by:",
          `Entity name: ${ENTITY}`,
          "Corporate registration: SECP Inc. No. 0336349 (private limited company under the Companies Act 2017, Pakistan)",
          "National Tax Number (NTN): J022405 (RTO Abbottabad)",
          `Registered office: ${ADDRESS}.`,
        ],
      },
      {
        h: "3. Eligibility & Age Restriction",
        p: `You must be at least 13 years of age (or the minimum legal age required in your country of residence) to access or use StreamPlay. If you are under the age of majority in your jurisdiction, you represent and warrant that you have obtained permission from your parent or legal guardian to access and use the Service.`,
      },
      {
        h: "4. The Service & Account Registration",
        p: [
          "StreamPlay is a digital media directory and aggregation platform that organizes publicly available live television streams and on-demand entertainment titles into an intuitive, accessible interface. The catalog is accessible free of charge: there are no subscriptions, no payments and no paid tiers.",
          `No account and no sign-in: StreamPlay does not offer user accounts and does not ask you to sign in with Google or any other identity provider. Your "Continue Watching" queue, favorite channels, custom playlists and platform preferences are stored locally in your own browser on your device and are not synchronized across devices or browser sessions; clearing your browser's site data for StreamPlay permanently deletes them. Our data practices are described in our Privacy Policy.`,
          "Operator-side integrations only: the operator may connect third-party services, such as Google Search Console, under the operator's own account for site administration and search analytics. These connections involve the operator exclusively — they do not create end-user accounts, and end users never sign in with Google.",
        ],
        links: [{ label: "Privacy Policy", href: "/privacy-policy/" }],
      },
      {
        h: "5. Third-Party Content & No-Hosting Disclaimer",
        p: [
          "StreamPlay does not host, upload, store, re-encode or transmit any video files, media segments or live streams on its origin servers.",
          "All live streams and media items cataloged on StreamPlay are curated from publicly accessible internet indexes and open CDN distribution endpoints. Clicking or playing media establishes a direct connection between your client device and third-party transmission origins. We exercise no operational control over external broadcasts, their availability or their content.",
        ],
      },
      {
        h: "6. Stream Availability & Geographic Restrictions",
        p: `Because streams originate from independent external networks, availability, resolution and connectivity may fluctuate without notice. Certain live broadcasts and regional channels may be subject to geographic restrictions (geo-blocking) imposed directly by external content distributors. We make no warranty that any particular channel or video stream will be uninterrupted, error-free or accessible in your jurisdiction.`,
      },
      {
        h: "7. Acceptable Use Policy",
        p: "When accessing or using StreamPlay, you agree not to:",
        list: [
          "Attempt to bypass, disable or tamper with security features of the platform or external media endpoints.",
          "Use automated scripts, bots, spiders or scrapers to extract directory listings or overload our infrastructure.",
          "Resell, sublicense, charge fees for or commercially exploit access to StreamPlay.",
          "Use the platform for any illegal purpose or in violation of local, national or international laws.",
        ],
      },
      {
        h: "8. Intellectual Property & Copyright / DMCA Policy",
        p: [
          `The StreamPlay brand name, custom interface designs, logos, software assets and original source code are the intellectual property of ${ENTITY}. All third-party channel names, brand trademarks, logos and media titles remain the property of their respective copyright and trademark owners.`,
          "We respect the intellectual property rights of others. If you believe that any link or directory listing on StreamPlay infringes your copyright, please submit a takedown notice to our designated copyright agent including: (a) identification of the copyrighted work claimed to be infringed; (b) the exact StreamPlay page, channel identifier or URL concerned; (c) your name, address and email; (d) a statement of your good-faith belief that the use is not authorized by the rights holder, its agent or the law; (e) a statement that the information in the notice is accurate and that you are the rights holder or authorized to act on their behalf; and (f) your signature (electronic is acceptable).",
          'Designated Copyright / DMCA Contact — subject line: "DMCA Takedown Request — StreamPlay".',
        ],
        links: [mailto(LEGAL_EMAIL)],
      },
      {
        h: "9. Disclaimer of Warranties & Limitation of Liability",
        p: [
          'StreamPlay is provided strictly on an "AS IS" and "AS AVAILABLE" basis, without warranties of any kind, whether express, implied or statutory.',
          `To the maximum extent permitted by applicable law, ${ENTITY}, its directors, employees and affiliates shall not be liable for any direct, indirect, incidental, special, consequential or punitive damages resulting from your access to, use of or inability to access the Service, including any external stream failures, data loss or network errors. Nothing in these Terms excludes liability that cannot legally be excluded.`,
        ],
      },
      {
        h: "10. Governing Law & Dispute Resolution",
        p: [
          "These Terms and any dispute or claim arising out of or related to your use of StreamPlay shall be governed by and construed in accordance with the laws of the Islamic Republic of Pakistan, without regard to its conflict-of-law provisions.",
          "Any legal suit, action or proceeding arising out of or related to these Terms shall be instituted exclusively in the competent courts located in Abbottabad, Khyber Pakhtunkhwa, Pakistan.",
        ],
      },
      {
        h: "11. Modifications to Terms",
        p: `We reserve the right to revise or update these Terms of Service at any time. When updates are made, we will revise the "Effective date" displayed on this page. Your continued use of StreamPlay following the posting of updated Terms constitutes your binding acceptance of such changes.`,
      },
      {
        h: "12. Contact Information",
        p: [
          "If you have questions, inquiries or legal concerns regarding these Terms, please contact us:",
          ENTITY,
          ADDRESS,
        ],
        links: [mailto(LEGAL_EMAIL)],
      },
      { h: "Effective date", p: EFFECTIVE },
    ],
  },
  refunds: {
    title: "Refund Policy",
    sections: [
      {
        h: "StreamPlay is free",
        p: `StreamPlay does not sell subscriptions and does not collect payments through this website. There are no plans, paid tiers, in-app purchases or charges of any kind, so there is nothing to refund.`,
      },
      {
        h: "If this ever changes",
        p: `If paid features are ever introduced, this policy will be updated and published before any charge is taken, and the refund rules that apply will be described here in plain language, consistent with applicable consumer law.`,
      },
      {
        h: "Payment-related questions",
        p: `If you believe you have been charged by someone in StreamPlay's name, that would not be a transaction made through this website — please report it to our support contact so we can investigate.`,
        links: [mailto(SUPPORT_EMAIL)],
      },
      { h: "Effective date", p: EFFECTIVE },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        h: "1. About This Policy",
        p: `This Privacy Policy explains what information StreamPlay collects, uses, stores and shares — and, just as importantly, what it does not. StreamPlay is a free streaming television directory operated by ${ENTITY}. It is an accountless service: there is no registration, no sign-in and no user profile on our servers. This policy applies to the website at https://stream.playbeatdigital.store and the StreamPlay web application.`,
      },
      {
        h: "2. Data Controller & Operating Entity",
        p: [
          `The data controller is ${ENTITY}, a private limited company incorporated in Pakistan under the Companies Act 2017 (SECP Inc. No. 0336349; NTN J022405, RTO Abbottabad).`,
          `Registered office: ${ADDRESS}.`,
          "Privacy and data-protection contact:",
        ],
        links: [mailto(LEGAL_EMAIL)],
      },
      {
        h: "3. Summary of Our Data Practices",
        p: `The short version: we collect no personal information from end users. There are no accounts, no sign-ups and no advertising or analytics trackers. Your viewing preferences live only in your own browser. The only Google user data StreamPlay can access belongs to the site operator, for Search Console administration — end users never sign in with Google. Each of these points is detailed below.`,
      },
      {
        h: "4. Information We Do Not Collect",
        p: `StreamPlay requires no registration. We do not ask for, collect or store your name, email address, phone number, payment details or any other identity or contact information, and we do not build user profiles. We do not sell or share personal information with advertisers or data brokers.`,
      },
      {
        h: "5. Information Stored Only on Your Device",
        p: `Your favorites, My List entries, recently watched channels, continue-watching positions and interface preferences are stored locally in your browser's storage on your own device. They are never uploaded to a server profile and cannot be synchronized across devices. Clearing your browser's site data for StreamPlay permanently deletes them.`,
      },
      {
        h: "6. Technical Request Data & Anonymous Votes",
        p: `When you use StreamPlay, our hosting provider (Vercel) processes standard technical request data such as IP address, browser type and request time in its server logs, used to deliver, secure and troubleshoot the service; this is transient infrastructure processing, not analytics or profiling by us. When you rate a channel's health with an up/down vote, an anonymous vote is stored so other viewers see more reliable channels first — votes contain no account, name or identity and cannot be linked back to you by us. We run no advertising, analytics or crash-reporting SDKs.`,
      },
      {
        h: "7. Cookies & Tracking",
        p: `StreamPlay does not use advertising, analytics or cross-site tracking cookies, and there is no cookie consent banner because there are no non-essential cookies to consent to. See our Cookie Policy for the full description of the limited local storage the site does use.`,
      },
      {
        h: "8. Google User Data We Access",
        p: `StreamPlay's public service requires no Google login, and end users never sign in with Google. The only Google user data StreamPlay can access is that of the site operator who connects StreamPlay's private administration dashboard to Google Search Console. That connection is established exclusively through Google's OAuth 2.0 flow, with the operator's explicit consent on Google's consent screen, and requests only the read-only scope https://www.googleapis.com/auth/webmasters.readonly. No other Google scopes, Gmail data, Drive data or profile data are requested.`,
      },
      {
        h: "9. What the Search Console Data Includes & How It Is Used",
        p: `For the Search Console properties the operator's Google account is authorized on, the dashboard reads: the list of Search Console sites on that account, search performance data (clicks, impressions, click-through rate and average position), the list of submitted sitemaps with their status, and indexing status from URL inspection. This data is used solely to display Search Console performance and indexing information to the operator inside the private dashboard so the operator can maintain and improve the site. It is used for no other purpose.`,
      },
      {
        h: "10. Google API Services User Data Policy — Limited Use",
        p: `StreamPlay's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.`,
        links: [
          {
            label: "Google API Services User Data Policy",
            href: "https://developers.google.com/terms/api-services-user-data-policy",
          },
        ],
      },
      {
        h: "11. How Google User Data Is Stored & Protected",
        p: `We store only the OAuth refresh token required to keep the operator's dashboard connected. The refresh token is stored server-side in our Supabase database and is not exposed to browsers; short-lived access tokens exist only in server memory for the duration of an API request. No Google user data is retained beyond short-lived operational caches on our own servers. Disconnecting in the dashboard deletes the stored refresh token immediately.`,
      },
      {
        h: "12. We Never Sell, Share or Mine Google User Data",
        p: `We do not sell, rent or lease Google user data. We do not share it with third parties except as needed to deliver the service (our hosting provider Vercel processes requests in transit, and Google processes API calls under its own terms). We do not allow humans to read this data except with the operator's consent, or when required by law or to investigate security incidents. We do not use Google user data for advertising, and we do not use it to train or improve machine-learning or artificial-intelligence models.`,
      },
      {
        h: "13. Third-Party Service Providers",
        p: `StreamPlay relies on a small number of service providers: Vercel (hosting and CDN), Supabase (anonymous channel-vote storage) and platform relays that deliver stream data. Their processing is limited to delivering the service. Third-party video sources themselves serve content from their own infrastructure under their own terms.`,
      },
      {
        h: "14. Retention & Security",
        p: `Locally stored data stays on your device until you clear it. Server-side logs and anonymous votes are retained only for operational purposes and rotated on a routine schedule. We apply reasonable technical safeguards appropriate to a free, accountless service, and we never request passwords or card numbers because there is nothing to log into or pay for.`,
      },
      {
        h: "15. Children",
        p: `StreamPlay is a general-audience service and is not directed to children under 13. Because we collect no registration or identity information, we do not knowingly hold children's personal data.`,
      },
      {
        h: "16. Your Rights & Deletion Requests",
        p: [
          "Depending on the law that applies to you, you may have rights to access, correct or delete personal data, or to object to processing. Because StreamPlay holds no identity data for end users, the practical way to exercise control is clearing your browser's site data for StreamPlay, which permanently deletes your locally stored preferences.",
          "To request deletion of any data that may be associated with you, email our dedicated deletion contact below. Verified deletion requests are handled promptly. For any other privacy question or request, use the privacy contact in section 2 above.",
        ],
        links: [
          {
            label: "privacy@playbeatdigital.store (deletion requests)",
            href: "mailto:privacy@playbeatdigital.store",
          },
        ],
      },
      {
        h: "17. Revoking Google Access",
        p: `The operator can revoke access at any time, in either of two ways: disconnecting Search Console in the private dashboard, which deletes the stored refresh token immediately; or via Google Account → Security → Third-party apps with account access (myaccount.google.com/permissions). After revocation StreamPlay can no longer read any Search Console data.`,
      },
      {
        h: "18. Changes to This Policy",
        p: `We may update this Privacy Policy from time to time to reflect changes in the service or applicable law. The current version, with its effective date, is always published on this page.`,
      },
      {
        h: "19. Contact Us",
        p: [ENTITY, ADDRESS],
        links: [mailto(LEGAL_EMAIL)],
      },
      { h: "Effective date", p: EFFECTIVE },
    ],
  },
  dmca: {
    title: "Copyright / Takedown Policy",
    sections: [
      {
        h: "Our position",
        p: `StreamPlay respects the intellectual property rights of others. StreamPlay is a discovery interface and directory: it does not host, store or upload video files. Live channels are curated from publicly available indexes of free-to-air and freely distributed streams, and playback connects to third-party sources outside our control. We nonetheless respond to clear reports of infringement in a timely manner.`,
      },
      {
        h: "How to submit a report",
        p: `Send copyright / takedown reports to our copyright contact. To help us act quickly, include: (a) identification of the copyrighted work claimed to be infringed; (b) the exact StreamPlay page, channel identifier or URL concerned; (c) your name, address and email; (d) a statement that you have a good-faith belief that the use is not authorized by the rights holder, its agent or the law; (e) a statement that the information in the notice is accurate and that you are the rights holder or authorized to act on their behalf; and (f) your signature (electronic is acceptable).`,
        links: [mailto(LEGAL_EMAIL)],
      },
      {
        h: "What we do",
        p: `We review complete reports and, where the report establishes that content accessible through StreamPlay infringes rights or that applicable law so requires, we remove or disable access to the affected listing or channel reference as soon as reasonably practicable. Where appropriate, we may ask reporters for clarifying details. A counter-notice process is available for affected parties: send a counter-notice to the same contact with the relevant listing and the basis for your objection.`,
      },
      {
        h: "Abuse of this process",
        p: `Knowingly submitting false infringement reports may expose the submitter to liability. We may decline to act on reports that are incomplete, not made in good faith, or outside the scope of this policy.`,
      },
      {
        h: "Copyright contact",
        p: `Copyright contact: ${ENTITY}, ${ADDRESS}.`,
        links: [mailto(LEGAL_EMAIL)],
      },
      { h: "Effective date", p: EFFECTIVE },
    ],
  },
  cookies: {
    title: "Cookie Policy",
    sections: [
      {
        h: "Summary",
        p: `StreamPlay does not use advertising cookies, analytics cookies, social-media trackers or any cross-site tracking. There is no cookie consent banner because there are no non-essential cookies to consent to.`,
      },
      {
        h: "What the site does store locally",
        p: `StreamPlay uses your browser's local storage (an equivalent of cookies that stays on your device and is not sent to our servers) to remember strictly functional preferences: your favorite channels and My List, recently watched channels, continue-watching positions, selected interface preferences and related settings. These entries exist only so the service works the way you left it.`,
      },
      {
        h: "Managing this data",
        p: `You can delete all of this data at any time by clearing site data for StreamPlay in your browser settings (or via the service's own clear-data options where provided). Blocking or clearing local storage may reset your favorites and playback positions, but nothing outside your own device is affected.`,
      },
      {
        h: "Questions",
        p: `Questions about this policy can be sent to our privacy contact.`,
        links: [mailto(LEGAL_EMAIL)],
      },
      { h: "Effective date", p: EFFECTIVE },
    ],
  },
  compliance: {
    title: "Compliance",
    sections: [
      {
        h: "Operator",
        p: `StreamPlay is operated by ${ENTITY}, a private limited company incorporated in Pakistan under the Companies Act 2017. Registration details: SECP incorporation (Inc.) No. 0336349; Federal Board of Revenue NTN J022405 (RTO Abbottabad); incorporated 7 May 2026. Registered office: ${ADDRESS}.`,
      },
      {
        h: "Nature of the service",
        p: `StreamPlay is a free aggregator and discovery interface for publicly available television streams and on-demand titles. It hosts no video content. Channels are curated from open, publicly available indexes of free-to-air and freely distributed streams.`,
      },
      {
        h: "Regulatory status",
        p: `The registration details above are company and tax registrations. We do not claim any broadcast, streaming or content license, approval or authorization beyond these registrations on this page. Where any activity of the service requires a specific regulatory permission, we are committed to obtaining it or restricting the relevant activity.`,
      },
      {
        h: "Commitments",
        p: `We aim to follow applicable law, respect intellectual-property rights (see our Copyright / Takedown Policy), honor consumer-protection principles, and keep the service free, honest and safe. Claims made across the site about the catalog, channel health and capabilities are kept deliberately factual and verifiable.`,
      },
      {
        h: "Reporting concerns",
        p: `Report legal, compliance or abuse concerns to our compliance contact.`,
        links: [mailto(LEGAL_EMAIL)],
      },
      { h: "Effective date", p: EFFECTIVE },
    ],
  },
  "content-policy": {
    title: "Content Policy",
    sections: [
      {
        h: "What we carry",
        p: `StreamPlay surfaces only content that is publicly and freely available: live channels curated from open indexes (including the iptv-org and Free-TV community indexes of free-to-air and freely distributed channels, whose data is published under CC0) and on-demand titles delivered through the platform's own relays. We do not host, upload or store video content on StreamPlay's own infrastructure.`,
      },
      {
        h: "Prohibited content",
        p: `Listings and streams that are unlawful, infringing, fraudulent, malicious (e.g. malware distribution), exploitative of children, or that violate others' privacy have no place on StreamPlay. If prohibited material is found in the directory, it is removed and the source is dropped from curation.`,
      },
      {
        h: "Family considerations",
        p: `StreamPlay aggregates general-audience public television from around the world and does not host user uploads. Because live channels come from third-party broadcasters, we cannot guarantee every moment of every stream matches every viewer's standards; parents may prefer to supervise younger viewers, and the on-demand catalog supports browsing by category.`,
      },
      {
        h: "Reporting content",
        p: `Report a content concern (infringement, legality, mislabeling, broken or inappropriate stream) with the title or channel name and, where possible, the exact identifier or URL. Reports are reviewed and acted on as described in our Copyright / Takedown Policy for rights matters.`,
        links: [mailto(LEGAL_EMAIL), { label: "Support (general issues)", href: `mailto:${SUPPORT_EMAIL}` }],
      },
      { h: "Effective date", p: EFFECTIVE },
    ],
  },
}
