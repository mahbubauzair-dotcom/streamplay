// Legal page DRAFTS supplied in references/footer-legal-pack — transcribed
// verbatim from the approved design pack. They contain unresolved [placeholders]
// and are NOT verified business facts. They are rendered only inside the info
// dialog with an "Unpublished draft" banner and must NOT be published as real
// policy pages until the owner details below are confirmed.
//
// Missing owner details (exact list for the site owner):
//   - legal entity name and business address
//   - legal / privacy / copyright / billing / compliance contact emails
//   - payment status (whether StreamPlay will ever sell subscriptions)
//   - effective dates for each policy
//   - governing law and dispute forum
//   - an actual cookie audit of the live site
//   - DMCA designated-agent registration (if claiming safe harbor)

export interface LegalDraft {
  title: string
  sections: { h?: string; p: string }[]
}

export const MISSING_LEGAL_DETAILS: string[] = [
  "legal entity name",
  "business address",
  "contact emails",
  "effective dates",
  "governing law",
]

export const LEGAL_DRAFTS: Record<string, LegalDraft> = {
  terms: {
    title: "Terms of Service",
    sections: [
      { h: "Important", p: "Draft template. Replace every bracketed placeholder and obtain legal review before publishing." },
      { h: "About StreamPlay", p: "StreamPlay is operated by [legal entity name], at [business address]. Contact: [legal contact email]." },
      { h: "Eligibility and accounts", p: "You must be legally able to accept these terms. Keep credentials confidential and report suspected unauthorized access." },
      { h: "Service and content", p: "Availability, catalogs, channels and quality may vary by location. Content should be offered only where the required rights or authorization exist. Do not use the service unlawfully." },
      { h: "Acceptable use", p: "Do not bypass security, disrupt the service, infringe rights, or distribute unlawful or harmful material." },
      { h: "Third parties and availability", p: "Third-party services have their own terms. We aim for reliable service but do not guarantee uninterrupted availability. Nothing excludes rights or liability that cannot legally be excluded." },
      { h: "Suspension, changes and law", p: "Access may be restricted for security, legal reasons or material breach. Governing law and dispute forum: [insert after legal review]." },
      { h: "Contact", p: "Questions: [legal contact email and postal address]." },
    ],
  },
  refunds: {
    title: "Refund Policy",
    sections: [
      { h: "Important", p: "Finalize only after confirming whether payments are enabled and reviewing applicable consumer law." },
      { h: "Payment status", p: "[If payments are disabled, state that StreamPlay does not currently sell subscriptions or collect payments through this website. Otherwise describe the actual plans and billing.]" },
      { h: "Eligibility and requests", p: "Describe the real refund rules for duplicate charges, failed activation, outages and cancellations. Do not remove mandatory consumer rights. Contact [billing email] with account email and transaction reference; never send passwords or full card numbers." },
      { h: "Processing and contact", p: "Explain realistic processing times. Billing contact: [billing email]. Effective date: [date]." },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      { h: "Important", p: "Draft only. It must accurately reflect your actual database, analytics, authentication, hosting, payment and retention practices." },
      { h: "Controller", p: "Data controller: [legal entity name], [business address]. Privacy contact: [privacy email]." },
      { h: "Information processed", p: "Depending on features used, information may include account/authentication identifiers, device/session data, preferences, watch-list/history, technical logs and support messages. Describe payment data only if actually handled." },
      { h: "Purposes and sharing", p: "Information may be used to provide and secure the service, maintain accounts, troubleshoot, answer support requests and meet legal duties. List actual service providers and any international transfers." },
      { h: "Cookies, retention and security", p: "Describe actual cookies/local storage, retention schedules, deletion procedures and safeguards. Do not claim tools or practices that are not deployed." },
      { h: "Rights and children", p: "Depending on applicable law, users have rights to access, correct, delete, export or object to processing. Contact [privacy email]. Set age/parental-consent rules after jurisdiction-specific review." },
      { h: "Changes and contact", p: "Effective date: [date]. Privacy contact: [email and postal address]." },
    ],
  },
  dmca: {
    title: "Copyright / Takedown Policy",
    sections: [
      { h: "Important", p: "Legal template only. Do not claim DMCA safe-harbor status or a designated-agent registration unless the required steps have actually been completed." },
      { h: "Submitting a report", p: "Send to [copyright email/address]. Include the copyrighted work, exact StreamPlay URL/content identifier, contact details, good-faith belief that the use is unauthorized, a statement of accuracy/authority, and your signature." },
      { h: "Review and counter-notices", p: "We will review notices and act as required by applicable law. Include a counter-notice process only if applicable and operationally supported." },
      { h: "Contact", p: "Copyright contact: [name/title, email, postal address]. Effective date: [date]." },
    ],
  },
  cookies: {
    title: "Cookie Policy",
    sections: [
      { h: "Overview", p: "Audit the live website and list only cookies and similar technologies it actually uses." },
      { h: "Cookie categories", p: "Strictly necessary cookies may support authentication and security. List preferences, analytics or advertising cookies only if enabled and explain their purposes and providers." },
      { h: "Managing choices", p: "Users can manage cookies in browser settings. Where required, non-essential cookies must wait for valid consent. Blocking essential cookies may affect site functionality." },
      { h: "Contact", p: "Contact: [privacy email]. Effective date: [date]." },
    ],
  },
  compliance: {
    title: "Compliance",
    sections: [
      { h: "Purpose", p: "This page is informational and does not itself establish a license, regulatory approval or legal compliance." },
      { h: "Lawful operation and rights", p: "StreamPlay intends to follow applicable law, privacy rules, consumer protections and intellectual-property rights. Publish only verified license/registration claims." },
      { h: "Operator and approvals", p: "Operator: [legal entity name]. Verified registration or license details, if applicable: [details]. Do not present pending registrations as completed approvals." },
      { h: "Reporting", p: "Contact [compliance email]. Effective date: [date]." },
    ],
  },
  "content-policy": {
    title: "Content Policy",
    sections: [
      { h: "Authorized content", p: "StreamPlay should display or distribute only content it owns, is licensed to use, or is otherwise legally authorized to make available. Metadata, artwork, trailers and streams may have separate rights." },
      { h: "Prohibited material", p: "Do not submit or distribute infringing, unlawful, privacy-violating, exploitative, abusive or malicious content. Apply age ratings and family filters where supported." },
      { h: "Reporting and review", p: "Report a concern to [content review email] with the title/URL and details. We may review reports and restrict or remove content as required by law and our rights obligations." },
      { h: "Contact", p: "Content policy contact: [content review email]. Effective date: [date]." },
    ],
  },
}

export const LEGAL_TITLES: Record<string, string> = Object.fromEntries(
  Object.entries(LEGAL_DRAFTS).map(([k, v]) => [k, v.title])
)
