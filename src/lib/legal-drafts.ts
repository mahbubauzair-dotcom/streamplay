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

export interface LegalDraft {
  title: string
  sections: { h?: string; p: string; links?: { label: string; href: string }[] }[]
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
        h: "About these terms",
        p: `These Terms of Service ("Terms") govern your use of StreamPlay, a free streaming television service. By accessing or using StreamPlay you agree to these Terms. If you do not agree, please do not use the service.`,
      },
      {
        h: "Who operates StreamPlay",
        p: `StreamPlay is operated by ${ENTITY}, a private limited company incorporated in Pakistan (SECP Inc. No. 0336349; NTN J022405, RTO Abbottabad), with its registered office at ${ADDRESS}.`,
      },
      {
        h: "The service",
        p: `StreamPlay aggregates publicly available live television channels and on-demand titles into a single interface. It is provided free of charge: there are no subscriptions, no payments and no paid tiers. StreamPlay hosts no video content itself — live channels are curated from open, publicly available channel indexes, and playback is delivered through third-party sources or platform relays. StreamPlay needs no account: your favorites, watch history and preferences are stored only in your own browser.`,
      },
      {
        h: "Availability",
        p: `Channel availability, catalog, stream quality and reliability vary by region, time and third-party source. Streams are provided by parties outside our control and may be geo-blocked, changed or discontinued by their operators without notice. We do not guarantee uninterrupted or error-free access to any specific channel or title.`,
      },
      {
        h: "Acceptable use",
        p: `You agree not to misuse StreamPlay: do not attempt to breach or bypass security, disrupt or overload the service, resell or charge others for access to it, use automated tools to abuse the service, or use StreamPlay in any way that violates applicable law or the rights of others.`,
      },
      {
        h: "Intellectual property",
        p: `The StreamPlay name, interface and original code are the property of the operator. Third-party channels, programmes, films and trademarks remain the property of their respective owners. StreamPlay does not claim ownership of any third-party content and, where a rights holder objects, we will act on reports as described in our Copyright / Takedown Policy.`,
      },
      {
        h: "Disclaimers and limitation of liability",
        p: `The service is provided "as is" and "as available" without warranties of any kind, express or implied, to the fullest extent permitted by law. To the maximum extent permitted by applicable law, the operator is not liable for indirect, incidental or consequential damages, or for the availability, accuracy or legality of third-party streams. Nothing in these Terms excludes liability that cannot legally be excluded.`,
      },
      {
        h: "Governing law and disputes",
        p: `These Terms are governed by the laws of the Islamic Republic of Pakistan. Any dispute arising out of or in connection with these Terms or the service is subject to the exclusive jurisdiction of the courts located at Abbottabad, Khyber Pakhtunkhwa, Pakistan.`,
      },
      {
        h: "Changes",
        p: `We may update these Terms from time to time. The current version, with its effective date, is always available in the Legal section of the site. Continued use after changes take effect constitutes acceptance of the updated Terms.`,
      },
      {
        h: "Contact",
        p: `Legal questions about these Terms can be sent to our legal contact, or by post to the registered office above.`,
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
        h: "Data controller",
        p: `The data controller is ${ENTITY}, ${ADDRESS}. Privacy contact:`,
        links: [mailto(LEGAL_EMAIL)],
      },
      {
        h: "No account, no personal profile",
        p: `StreamPlay requires no registration. We do not ask for, collect or store your name, email address, phone number or payment details, and we do not sell or share personal information with advertisers or data brokers.`,
      },
      {
        h: "Information stored only in your browser",
        p: `Your favorites, My List entries, recently watched channels, continue-watching positions and interface preferences are stored locally in your browser's storage on your own device. They are never uploaded to a server profile. Clearing your browser's site data for StreamPlay permanently deletes them.`,
      },
      {
        h: "Anonymous service information",
        p: `When you use StreamPlay, our hosting provider (Vercel) processes standard technical request data such as IP address, browser type and request time in its server logs, used to deliver, secure and troubleshoot the service. When you rate a channel's health with an up/down vote, an anonymous vote is stored so other viewers see more reliable channels first — votes contain no account, name or identity and cannot be linked back to you by us.`,
      },
      {
        h: "Cookies and tracking",
        p: `StreamPlay does not use advertising, analytics or cross-site tracking cookies. See our Cookie Policy for the full description of the limited local storage the site does use.`,
      },
      {
        h: "Third-party services",
        p: `StreamPlay relies on a small number of service providers: Vercel (hosting and CDN), Supabase (anonymous channel-vote storage) and platform relays that deliver stream data. Their processing is limited to delivering the service. When the site operator connects the private administration dashboard, Google processes Search Console API requests under Google's own terms — see the Google user data sections below. Third-party video sources themselves may serve content from their own infrastructure under their own terms.`,
      },
      {
        h: "Retention and security",
        p: `Locally stored data stays on your device until you clear it. Server-side logs and anonymous votes are retained only for operational purposes and rotated on a routine schedule. We apply reasonable technical safeguards appropriate to a free, accountless service, and we never request passwords or card numbers because there is nothing to log into or pay for.`,
      },
      {
        h: "Children",
        p: `StreamPlay is a general-audience service and is not directed to children. Because we collect no registration or identity information, we do not knowingly hold children's personal data.`,
      },
      {
        h: "Your rights",
        p: `Depending on the law that applies to you, you may have rights to access, correct or delete personal data, or to object to processing. Since StreamPlay holds no identity data, the practical way to exercise control is clearing your browser's site data. For any privacy question or request, contact our privacy contact above.`,
      },
      {
        h: "Google user data we access",
        p: `StreamPlay's public service requires no Google login and end users never sign in with Google. The only Google user data StreamPlay can access is that of the site operator who connects StreamPlay's private administration dashboard to Google Search Console. That connection is established exclusively through Google's OAuth 2.0 flow, with the operator's explicit consent on Google's consent screen, and requests only the read-only scope https://www.googleapis.com/auth/webmasters.readonly. No other Google scopes, Gmail data, Drive data or profile data are requested.`,
      },
      {
        h: "Google API Services User Data Policy — Limited Use",
        p: `StreamPlay's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.`,
        links: [
          {
            label: "Google API Services User Data Policy",
            href: "https://developers.google.com/terms/api-services-user-data-policy",
          },
        ],
      },
      {
        h: "What the Search Console data includes and how it is used",
        p: `For the Search Console properties the operator's Google account is authorized on, the dashboard reads: the list of Search Console sites on that account, search performance data (clicks, impressions, click-through rate and average position), the list of submitted sitemaps with their status, and indexing status from URL inspection. This data is used solely to display Search Console performance and indexing information to the operator inside the private dashboard so the operator can maintain and improve the site. It is used for no other purpose.`,
      },
      {
        h: "How Google user data is stored and protected",
        p: `We store only the OAuth refresh token required to keep the operator's dashboard connected. The refresh token is stored server-side in our Supabase database and is not exposed to browsers; short-lived access tokens exist only in server memory for the duration of an API request. No Google user data is retained beyond short-lived operational caches on our own servers. Disconnecting in the dashboard deletes the stored refresh token immediately.`,
      },
      {
        h: "We never sell, share or mine Google user data",
        p: `We do not sell, rent or lease Google user data. We do not share it with third parties except as needed to deliver the service (our hosting provider Vercel processes requests in transit, and Google processes API calls under its own terms). We do not allow humans to read this data except with the operator's consent, or when required by law or to investigate security incidents. We do not use Google user data for advertising, and we do not use it to train or improve machine-learning or artificial-intelligence models.`,
      },
      {
        h: "Revoking Google access",
        p: `The operator can revoke access at any time, in either of two ways: disconnecting Search Console in the private dashboard, which deletes the stored refresh token immediately; or via Google Account → Security → Third-party apps with account access (myaccount.google.com/permissions). After revocation StreamPlay can no longer read any Search Console data. Data deletion requests concerning the operator connection are handled promptly — send them to our privacy contact above. Questions about this policy or our data practices can also be sent there.`,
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
