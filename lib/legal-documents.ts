import { RECEIPT_DISCLAIMER } from './receipts';

export type LegalDocumentSlug =
  | 'terms'
  | 'privacy'
  | 'disclaimer'
  | 'refunds'
  | 'acceptable-use'
  | 'android-sms-disclosure';

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  callout?: string;
}

export interface LegalDocument {
  slug: LegalDocumentSlug;
  shortTitle: string;
  title: string;
  summary: string;
  audience: string;
  lastUpdated: string;
  sections: LegalSection[];
}

export const LEGAL_EFFECTIVE_DATE = 'December 17, 2026';
export const LEGAL_VERSION = '1.0';

export const LEGAL_OPERATOR = {
  brand: 'BirrGate',
  organization: 'Nexgrid Digital Systems',
  city: 'Addis Ababa',
  country: 'Federal Democratic Republic of Ethiopia',
  contactEmail: 'amanuealh59@gmail.com',
  entityStatus: 'Pending formal registration',
  tradeLicense: 'To be completed prior to public launch',
  tin: 'To be completed prior to public launch',
  registeredAddress: 'To be completed prior to public launch',
} as const;

export const LEGAL_TEMPLATE_NOTICE =
  'Draft template notice: These documents are starter legal policies tailored to BirrGate’s non-custodial Telebirr verification workflow. They do not constitute legal advice and do not by themselves license or authorize a regulated payment service. Before processing live public payments, have a qualified Ethiopian advocate review and customize these terms, fill in your registered business details, and complete all required business, tax, and regulatory approvals.';

export const LEGAL_DOCUMENTS: readonly LegalDocument[] = [
  {
    slug: 'terms',
    shortTitle: 'Terms',
    title: 'Terms of Service',
    summary:
      'Rules governing merchant accounts, hosted Telebirr checkout pages, API usage, liability limits, and Ethiopian governing law.',
    audience: 'Merchants & Payers',
    lastUpdated: LEGAL_EFFECTIVE_DATE,
    sections: [
      {
        id: 'scope',
        heading: '01. Scope of Service',
        paragraphs: [
          `These Terms of Service ("Terms") govern your access to and use of ${LEGAL_OPERATOR.brand}, an independent software platform operated by ${LEGAL_OPERATOR.organization} ("we", "us", or "Operator").`,
          'BirrGate provides hosted Telebirr payment instruction links, transaction reference tracking, project API keys, signed webhook notifications, Android SMS verification tooling, and internal operational receipts.',
          'By accessing the merchant console, connecting a project via API or the Android companion verifier, or submitting a transaction reference on a hosted checkout page, you agree to be bound by these Terms and our accompanying legal policies.',
        ],
      },
      {
        id: 'non-custodial',
        heading: '02. Software-Only, Non-Custodial Model',
        paragraphs: [
          'BirrGate is a technical checkout and verification layer. We do not open wallets, accept deposits, pool funds, hold escrow balances, clear transfers, or execute payouts.',
          'Every Telebirr payment is sent directly by the customer from their own Telebirr account to the merchant’s designated Telebirr account. The underlying commercial sale—including pricing, delivery, quality, and statutory tax invoicing—exists strictly between the merchant and the customer.',
        ],
      },
      {
        id: 'accounts',
        heading: '03. Accounts, Provisioning & Approval',
        paragraphs: [
          'Public self-registration is disabled. Operator accounts (including administrator and operator roles) are provisioned solely by the designated Master Administrator of the organization.',
        ],
        bullets: [
          'You are responsible for keeping passwords, API secret keys, webhook signing secrets, and Android pairing codes confidential.',
          'Projects submitted by non-master operators remain paused until explicitly reviewed and approved by the Master Administrator.',
          'You must notify the Master Administrator immediately if you suspect unauthorized access, leaked API credentials, or a lost paired Android device.',
        ],
      },
      {
        id: 'merchant-obligations',
        heading: '04. Merchant Responsibilities',
        paragraphs: [
          'Merchants using BirrGate to collect direct Telebirr transfers represent and warrant that:',
        ],
        bullets: [
          'They lawfully own or are authorized to receive payments into the Telebirr account number registered on each project.',
          'Their business, goods, and services comply with all applicable laws, licensing rules, consumer protection rules, and tax obligations in Ethiopia.',
          'They issue official government tax invoices or fiscal receipts whenever required by Ethiopian tax authorities, as BirrGate receipts are strictly internal operational records.',
          'They verify webhook signatures before unlocking paid goods, subscriptions, or services in downstream applications.',
        ],
      },
      {
        id: 'customer-obligations',
        heading: '05. Payer Responsibilities',
        paragraphs: [
          'Before transferring Ethiopian Birr (ETB), customers must double-check the merchant’s displayed receiver name, Telebirr phone number, and exact ETB amount shown on the checkout page.',
          'After completing a transfer in Telebirr, the customer must submit the accurate Telebirr transaction reference number so the merchant’s verifier can match the payment. Sending an incorrect amount or submitting an unrelated reference may delay or prevent automatic confirmation.',
        ],
      },
      {
        id: 'availability',
        heading: '06. Service Availability & Third-Party Dependencies',
        paragraphs: [
          'Automated confirmation relies on timely delivery of Telebirr SMS receipts over the mobile network, power and internet connectivity on the merchant’s paired Android device, and cloud hosting availability.',
          'We aim for reliable operation but do not guarantee uninterrupted, error-free, or instantaneous SMS delivery or webhook execution. Merchants should maintain a fallback verification procedure for delayed SMS messages.',
        ],
      },
      {
        id: 'suspension',
        heading: '07. Suspension & Termination',
        paragraphs: [
          'We or the Master Administrator may pause a project, rotate or revoke API keys, disconnect a pairing code, or disable a user account at any time if we reasonably suspect fraud, unauthorized access, violation of our Acceptable Use Policy, or a legal or regulatory requirement.',
          'Termination stops future checkout initialization and automated webhooks, while audit logs and historical records may be retained as required for security, dispute resolution, or applicable law.',
        ],
      },
      {
        id: 'ip',
        heading: '08. Intellectual Property',
        paragraphs: [
          `The ${LEGAL_OPERATOR.brand} software, interface design, documentation, and branding remain the property of ${LEGAL_OPERATOR.organization} and its licensors. Nothing in these Terms transfers ownership of the platform.`,
          'Telebirr and Ethio telecom are trademarks of Ethio telecom. They are referenced solely to describe compatibility with direct Telebirr transfers and do not imply partnership or endorsement.',
        ],
      },
      {
        id: 'liability',
        heading: '09. Disclaimers & Limitation of Liability',
        paragraphs: [
          'To the maximum extent permitted by applicable Ethiopian law, BirrGate is provided on an "as is" and "as available" basis without warranties of merchantability, fitness for a particular purpose, or uninterrupted network delivery.',
          'We are not liable for funds sent to an incorrect Telebirr number, delayed or missing mobile carrier SMS alerts, defective or undelivered merchant goods, third-party outages, or indirect, incidental, or consequential damages.',
        ],
      },
      {
        id: 'governing-law',
        heading: '10. Governing Law & Disputes',
        paragraphs: [
          `These Terms are governed by the laws of the ${LEGAL_OPERATOR.country}. Any dispute arising from these Terms that cannot be resolved amicably within thirty (30) days shall be submitted to the competent courts in ${LEGAL_OPERATOR.city}, Ethiopia.`,
          `Questions regarding these Terms may be directed to ${LEGAL_OPERATOR.contactEmail}.`,
        ],
      },
    ],
  },
  {
    slug: 'privacy',
    shortTitle: 'Privacy',
    title: 'Privacy & SMS Data Policy',
    summary:
      'How BirrGate collects, uses, secures, and retains account, checkout, webhook, and Telebirr SMS verification data.',
    audience: 'All Users & Payers',
    lastUpdated: LEGAL_EFFECTIVE_DATE,
    sections: [
      {
        id: 'overview',
        heading: '01. Overview & Commitment',
        paragraphs: [
          `This Privacy Policy explains how ${LEGAL_OPERATOR.organization} collects, processes, stores, and protects personal and operational data across the ${LEGAL_OPERATOR.brand} web console, hosted checkout pages, APIs, and Android SMS verifier.`,
          'We collect only the minimum information required to initiate payment references, verify incoming Telebirr credit confirmations, deliver signed webhooks, and maintain an auditable record of account activity.',
        ],
      },
      {
        id: 'data-collected',
        heading: '02. Information We Collect',
        paragraphs: [
          'Depending on how you interact with BirrGate, we may process the following categories of data:',
        ],
        bullets: [
          'Account and operator data: full name, username, organization name, role (master, admin, or operator), hashed password, and account status.',
          'Merchant project data: project name, environment (test or live), receiver Telebirr number and account name, webhook target URL, hashed secret keys, webhook signing secrets, and Android pairing codes.',
          'Transaction and checkout data: internal transaction reference, ETB amount, optional order description, optional customer display name, submitted Telebirr reference number, verification status, and timestamps.',
          'Technical and security records: webhook delivery logs (target URL, HTTP status, delivery timestamp) and session verification metadata needed to protect endpoints.',
        ],
      },
      {
        id: 'sms-processing',
        heading: '03. Telebirr SMS Verification Data',
        paragraphs: [
          'When a merchant pairs the Android SMS verifier app with an approved project, the app inspects incoming Telebirr payment confirmation messages solely to extract the payment amount, transaction reference number, sender label, and receipt timestamp.',
          'BirrGate does not read or harvest personal text conversations, one-time passwords (OTPs), banking PINs, contacts, call logs, photos, or location data.',
          'Extracted confirmation details are matched against pending orders belonging to authorized projects on the same organization/Telebirr account and stored as part of the merchant’s verification audit trail.',
        ],
      },
      {
        id: 'how-used',
        heading: '04. How We Use Information',
        paragraphs: ['We use collected information strictly to:'],
        bullets: [
          'Authenticate console users, enforce role permissions, and require Master Administrator approval for new merchant projects.',
          'Display accurate direct-transfer instructions on hosted checkout pages.',
          'Match incoming Telebirr confirmations against pending orders and prevent duplicate confirmation or amount-mismatch errors.',
          'Send HMAC-signed webhook notifications to the merchant’s registered backend URL and issue internal operational receipts.',
          'Investigate errors, prevent abuse or unauthorized access, and comply with applicable Ethiopian legal obligations.',
        ],
      },
      {
        id: 'sharing',
        heading: '05. Data Sharing & Cloud Infrastructure',
        paragraphs: [
          'We do not sell personal data or Telebirr transaction records to advertisers or data brokers.',
          'Data is shared only with: (a) the merchant whose project initiated the payment (including via their configured webhook URL), (b) cloud infrastructure providers hosting the application and Firebase Firestore database under strict server-side access controls, and (c) competent authorities where required by applicable law or valid court order.',
        ],
      },
      {
        id: 'security',
        heading: '06. Security Measures',
        paragraphs: [
          'We apply administrative and technical safeguards designed to protect records against unauthorized access, alteration, or disclosure:',
        ],
        bullets: [
          'Passwords and API secret keys are stored using cryptographic hashing rather than plaintext.',
          'Internal server storage records are blocked from direct browser access and enforced through authenticated server endpoints.',
          'Public checkout URLs and webhooks reject private/internal network targets, and webhooks include cryptographic signatures so merchants can verify authenticity.',
          'HTTPS encryption protects data transmitted between browsers, merchant servers, the Android verifier, and BirrGate.',
        ],
      },
      {
        id: 'retention',
        heading: '07. Data Retention',
        paragraphs: [
          'We retain active account, project, transaction, SMS confirmation, and receipt records for as long as the workspace remains active or as needed for dispute support, fraud prevention, and record-keeping obligations under Ethiopian law.',
          'The Master Administrator may delete unused projects, disable operator accounts, or perform authorized workspace resets. Backups or cloud logs may persist briefly in accordance with infrastructure retention schedules.',
        ],
      },
      {
        id: 'rights',
        heading: '08. Your Rights & Contact',
        paragraphs: [
          'Subject to applicable Ethiopian personal data protection law, individuals may request access to, correction of, or deletion of personal data held about them, subject to legitimate security and statutory record-keeping requirements.',
          `Customers requesting updates to an order should first contact the merchant directly. All other privacy inquiries may be sent to ${LEGAL_OPERATOR.contactEmail}.`,
        ],
      },
    ],
  },
  {
    slug: 'disclaimer',
    shortTitle: 'Disclaimer',
    title: 'Regulatory Notice & Non-Custodial Disclaimer',
    summary:
      'Important disclosures covering non-affiliation with Ethio telecom/Telebirr, regulatory status, and internal-only receipts.',
    audience: 'Public, Merchants & Auditors',
    lastUpdated: LEGAL_EFFECTIVE_DATE,
    sections: [
      {
        id: 'no-affiliation',
        heading: '01. Independence from Ethio telecom & Telebirr',
        paragraphs: [
          `${LEGAL_OPERATOR.brand} is an independent software system developed and operated by ${LEGAL_OPERATOR.organization}. It is NOT owned by, affiliated with, sponsored by, endorsed by, or officially partnered with Ethio telecom or telebirr®. `,
          'All references to "Telebirr" and "*127#" describe the existing third-party mobile money service used directly by customers to pay merchants. All trademarks remain the property of their respective owners.',
        ],
      },
      {
        id: 'no-custody',
        heading: '02. No Custody, Settlement, or Money Transmission',
        paragraphs: [
          'BirrGate never receives, holds, controls, pools, settles, or disburses customer funds at any point in the payment lifecycle.',
          'Funds move strictly peer-to-peer or customer-to-merchant directly inside Telebirr from the payer’s Telebirr account to the merchant’s own Telebirr account. Because BirrGate is not a party to the funds transfer, it cannot debit accounts, freeze Telebirr balances, or execute reversals.',
        ],
      },
      {
        id: 'regulatory-status',
        heading: '03. Regulatory & Licensing Status',
        paragraphs: [
          'Unless and until explicitly licensed and announced otherwise, BirrGate is NOT a bank, microfinance institution, payment instrument issuer, payment system operator, or licensed payment gateway authorized by the National Bank of Ethiopia (NBE).',
          'Before offering BirrGate commercially to unrelated third-party merchants or processing public transactions at scale, the Operator must verify regulatory classification under applicable NBE payment system laws and directives and obtain any required license, sandbox authorization, or commercial registration.',
        ],
      },
      {
        id: 'receipt-disclaimer',
        heading: '04. Status of BirrGate Receipts',
        paragraphs: [
          'Every payment verification receipt generated by BirrGate carries the following locked, immutable notice:',
        ],
        callout: RECEIPT_DISCLAIMER,
      },
      {
        id: 'tax-obligations',
        heading: '05. Tax & Fiscal Invoicing Responsibility',
        paragraphs: [
          'Merchants remain solely responsible for calculating, collecting, reporting, and remitting VAT, turnover tax, withholding tax, and income tax, and for issuing official fiscal receipts or government-recognized tax invoices to buyers where required by Ethiopian law.',
        ],
      },
      {
        id: 'entity-details',
        heading: '06. Operator Identification',
        paragraphs: [
          `Operator name: ${LEGAL_OPERATOR.organization}. Brand: ${LEGAL_OPERATOR.brand}. Jurisdiction: ${LEGAL_OPERATOR.city}, ${LEGAL_OPERATOR.country}.`,
          `Registration status: ${LEGAL_OPERATOR.entityStatus}. Trade license: ${LEGAL_OPERATOR.tradeLicense}. TIN: ${LEGAL_OPERATOR.tin}. Registered address: ${LEGAL_OPERATOR.registeredAddress}.`,
        ],
      },
    ],
  },
  {
    slug: 'refunds',
    shortTitle: 'Refunds',
    title: 'Refund & Dispute Policy',
    summary:
      'How refunds, overpayments, underpayments, wrong references, and order disputes are handled between payers and merchants.',
    audience: 'Payers & Merchants',
    lastUpdated: LEGAL_EFFECTIVE_DATE,
    sections: [
      {
        id: 'merchant-issued',
        heading: '01. Refunds Are Issued Directly by the Merchant',
        paragraphs: [
          'Because every Telebirr payment is sent directly to the merchant’s own Telebirr account, BirrGate does not hold your money and cannot reverse or refund a Telebirr transfer on a merchant’s behalf.',
          'All refund, return, cancellation, and exchange requests are governed by the selling merchant’s refund policy and applicable Ethiopian consumer protection law.',
        ],
      },
      {
        id: 'how-to-request',
        heading: '02. How to Request a Refund',
        paragraphs: [
          'If you need a refund for a cancelled order, duplicate payment, or undelivered item, contact the merchant directly and provide:',
        ],
        bullets: [
          'The Telebirr transaction reference number from your SMS receipt.',
          'The BirrGate order reference (tx_ref) and, if available, the internal receipt number.',
          'The exact ETB amount transferred, the date/time of transfer, and the reason for the request.',
        ],
      },
      {
        id: 'mismatches',
        heading: '03. Amount Mismatches & Wrong References',
        paragraphs: [
          'Underpayments or overpayments: When strict amount matching is enabled, a transfer whose ETB amount differs from the requested checkout total is flagged as an amount mismatch and is not automatically marked paid. Contact the merchant to either complete the balance or arrange a return of the transferred amount.',
          'Typo in reference number: While an order is awaiting confirmation, you may select "Edit Telebirr reference number" on the checkout screen to correct a mistyped reference before the order closes.',
          'Duplicate transfers: If you accidentally paid the same order twice via Telebirr, BirrGate blocks duplicate automated confirmation of the same order; contact the merchant with both Telebirr reference numbers so they can refund the extra transfer.',
        ],
      },
      {
        id: 'wrong-number',
        heading: '04. Transfers Sent to an Unrelated Number',
        paragraphs: [
          'If you entered a wrong Telebirr phone number inside the Telebirr app or USSD menu (*127#), neither BirrGate nor the merchant receives those funds. You must contact Ethio telecom / Telebirr customer support immediately to request assistance with a misdirected transfer.',
        ],
      },
      {
        id: 'dispute-support',
        heading: '05. How BirrGate Assists with Disputes',
        paragraphs: [
          'If a merchant fails to respond to a good-faith payment dispute, BirrGate may review internal verification timestamps, confirmation logs, and webhook delivery statuses to assist both parties, and may suspend a merchant project that engages in repeated unresolved disputes or deceptive practices.',
          `Escalate suspected merchant fraud or unresolved disputes to ${LEGAL_OPERATOR.contactEmail} with your order reference and Telebirr SMS reference.`,
        ],
      },
    ],
  },
  {
    slug: 'acceptable-use',
    shortTitle: 'Acceptable Use',
    title: 'Merchant & Acceptable Use Policy',
    summary:
      'Prohibited businesses, anti-fraud and AML expectations, API security conduct, and enforcement standards.',
    audience: 'Merchants & Developers',
    lastUpdated: LEGAL_EFFECTIVE_DATE,
    sections: [
      {
        id: 'purpose',
        heading: '01. Purpose',
        paragraphs: [
          'This Acceptable Use Policy sets out the activities that are strictly prohibited on BirrGate. Every operator, developer, and merchant project must comply with these rules at all times.',
        ],
      },
      {
        id: 'prohibited-activities',
        heading: '02. Prohibited Goods, Services & Activities',
        paragraphs: [
          'You may not use BirrGate to facilitate, promote, or collect payments for:',
        ],
        bullets: [
          'Any activity, product, or service that is illegal under Ethiopian law or applicable international regulations.',
          'Fraud, phishing, impersonation of Ethio telecom, Telebirr, banks, or government agencies, pyramid/Ponzi schemes, or deceptive billing.',
          'Unlicensed financial services, illegal foreign-currency exchange, unauthorized hawala/remittance operations, or money laundering and terrorist financing.',
          'Illegal narcotics, weapons, explosives, stolen goods, counterfeit items, or pirated/infringing digital products.',
          'Unlawful gambling, betting without a valid license, or adult/exploitative content prohibited by law.',
          'Malware, spyware, credential harvesting, or unauthorized access to computer systems or telecommunications networks.',
        ],
      },
      {
        id: 'sms-integrity',
        heading: '03. Ethical Use of SMS Verification',
        paragraphs: [
          'The Android SMS verifier may only be installed on a device that you own or are expressly authorized to operate for receiving Telebirr business confirmations.',
          'You may not install the verifier covertly on another person’s device, forge or fabricate Telebirr SMS text payloads to trick downstream webhooks, or repurpose the confirmation API to collect private non-payment messages.',
        ],
      },
      {
        id: 'technical-integrity',
        heading: '04. API, Webhook & Platform Security',
        paragraphs: ['When integrating with BirrGate APIs, you must not:'],
        bullets: [
          'Share, publish, or embed secret API keys (BG-SECK_*) or webhook secrets (BG-WHSEC-*) in public client-side code or repositories.',
          'Configure webhook URLs pointing to internal, loopback, link-local, or cloud metadata network addresses.',
          'Probe, bypass, or disrupt authentication, project scoping, rate controls, or another merchant’s records.',
          'Use test-mode projects to mislead customers into believing a live purchase has been completed.',
        ],
      },
      {
        id: 'enforcement',
        heading: '05. Review & Enforcement',
        paragraphs: [
          'The Master Administrator reviews and approves projects prior to activation. We may immediately reject, pause, or revoke credentials for any project suspected of violating this policy, and may preserve logs and cooperate with law enforcement or regulators where required by law.',
        ],
      },
    ],
  },
  {
    slug: 'android-sms-disclosure',
    shortTitle: 'Android SMS',
    title: 'Android SMS Verifier Disclosure',
    summary:
      'Prominent disclosure detailing SMS/notification permissions, exact extracted fields, pairing controls, and revocation.',
    audience: 'Android App Operators',
    lastUpdated: LEGAL_EFFECTIVE_DATE,
    sections: [
      {
        id: 'purpose',
        heading: '01. Why the Android Verifier Requests SMS Access',
        paragraphs: [
          'The BirrGate Android SMS Verifier companion application automates matching of incoming Telebirr payment confirmations with pending merchant checkout orders so customers do not have to wait for manual console approval.',
          'To provide this core functionality, the Android app requires permission to inspect incoming Telebirr payment confirmation SMS messages (or Telebirr notification text, depending on the installed APK mode) while the app is running or active in the background on the merchant’s dedicated phone.',
        ],
      },
      {
        id: 'data-extracted',
        heading: '02. Exact Data Read & Transmitted',
        paragraphs: [
          'Only incoming messages matching recognized Telebirr credit confirmation patterns ("received ETB" / "Birr" and a transaction reference) are forwarded to your configured BirrGate server over HTTPS using your project’s pairing code:',
        ],
        bullets: [
          'Sender address identifier (to verify the message originated from Telebirr).',
          'Confirmation message text containing the credited ETB amount, payer label, timestamp, and Telebirr transaction reference number.',
          'Device identifier label and timestamp of receipt for audit logging.',
        ],
      },
      {
        id: 'not-collected',
        heading: '03. What Is Never Collected',
        paragraphs: ['The Android verifier is strictly designed NOT to collect or upload:'],
        bullets: [
          'Personal conversations, outgoing transfer SMS messages, or promotional alerts.',
          'One-time passwords (OTPs), verification codes, Telebirr PINs, or account balances unrelated to a matching credit confirmation.',
          'Device contacts, call logs, photos, microphone audio, or GPS location.',
        ],
      },
      {
        id: 'controls',
        heading: '04. Pairing Controls & How to Revoke Access',
        paragraphs: [
          'Every Android verifier instance connects only after an operator enters a project-specific Android pairing code (BG-ANDR-*) issued from the BirrGate console. Requests without a recognized, active project pairing code are rejected by the server.',
          'You can stop SMS forwarding at any time by: (a) toggling verification off or uninstalling the Android app, (b) revoking SMS/notification permission in Android System Settings, or (c) pausing the project or rotating credentials inside the BirrGate console.',
        ],
      },
    ],
  },
] as const;

export function getAllLegalSlugs(): LegalDocumentSlug[] {
  return LEGAL_DOCUMENTS.map((doc) => doc.slug);
}

export function isValidLegalSlug(slug: string): slug is LegalDocumentSlug {
  return LEGAL_DOCUMENTS.some((doc) => doc.slug === slug);
}

export function getLegalDocumentBySlug(slug: string): LegalDocument | undefined {
  if (!isValidLegalSlug(slug)) return undefined;
  return LEGAL_DOCUMENTS.find((doc) => doc.slug === slug);
}

export function getAdjacentLegalDocuments(slug: LegalDocumentSlug): {
  prev: LegalDocument | null;
  next: LegalDocument | null;
} {
  const index = LEGAL_DOCUMENTS.findIndex((doc) => doc.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: index > 0 ? LEGAL_DOCUMENTS[index - 1] : null,
    next: index < LEGAL_DOCUMENTS.length - 1 ? LEGAL_DOCUMENTS[index + 1] : null,
  };
}
