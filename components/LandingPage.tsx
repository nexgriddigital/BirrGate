'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  Mail,
  Menu,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { EthiopiaBackdrop } from './EthiopiaBackdrop';
import { copyTextSafely } from '@/lib/clipboard';
import { LEGAL_OPERATOR } from '@/lib/legal-documents';

const LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg';
const PRODUCTION_API_BASE = 'https://birrgate.nexgrid.lol/api/v1';

const NAV_LINKS = [
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#capabilities', label: 'Capabilities' },
  { href: '#developers', label: 'Developers' },
  { href: '#security', label: 'Security' },
] as const;

const HERO_SPECS = [
  { label: 'ETB', detail: 'Direct Telebirr settlement' },
  { label: 'Non-custodial', detail: 'Zero pooled balances' },
  { label: 'HMAC-SHA256', detail: 'Signed webhooks' },
  { label: 'Multi-project', detail: 'Test and live keys' },
] as const;

const HERO_HIGHLIGHTS = [
  { label: 'Settlement path', value: 'Customer to merchant Telebirr' },
  { label: 'SMS verification', value: 'Exact ETB and reference match' },
  { label: 'Verified output', value: 'BG-RCPT receipt · 80mm PDF' },
] as const;

interface FlowStep {
  id: string;
  index: string;
  title: string;
  summary: string;
  endpointLabel: string;
  endpointValue: string;
  rows: ReadonlyArray<{ key: string; value: string; mono?: boolean }>;
  note: string;
}

const FLOW_STEPS: ReadonlyArray<FlowStep> = [
  {
    id: 'initialize',
    index: '01.',
    title: 'Initialize checkout',
    summary:
      'Generate a hosted ETB payment link from the merchant console or your backend using your project secret key.',
    endpointLabel: 'Request',
    endpointValue: 'POST /api/v1/transaction/initialize',
    rows: [
      { key: 'tx_ref', value: 'bg_tx_9f4a2c18d7014e22', mono: true },
      { key: 'Amount', value: '1,250.00 ETB', mono: true },
      { key: 'Environment', value: 'live · strict amount match' },
      { key: 'Status', value: 'awaiting_payment', mono: true },
      {
        key: 'Hosted URL',
        value: 'https://birrgate.nexgrid.lol/pay/bg_tx_9f4a2c18d7014e22',
        mono: true,
      },
    ],
    note: 'Each session is signed server-side and linked strictly to the destination Telebirr number configured on the project.',
  },
  {
    id: 'pay',
    index: '02.',
    title: 'Customer pays via Telebirr',
    summary:
      'The buyer sends the exact ETB total directly to your Telebirr account and enters their Telebirr transaction reference on the hosted page.',
    endpointLabel: 'Hosted Checkout',
    endpointValue: '/pay/:txRef',
    rows: [
      { key: 'Pay to account', value: 'Merchant Telebirr Account (09xx / 07xx)' },
      { key: 'Expected total', value: '1,250.00 ETB', mono: true },
      { key: 'Submitted reference', value: 'DLG6NG1A6K', mono: true },
      { key: 'Status', value: 'submitted_for_confirmation', mono: true },
      { key: 'Funds location', value: 'Merchant’s own Telebirr wallet' },
    ],
    note: 'BirrGate never sits in the middle of the transfer. Funds move straight from customer to merchant.',
  },
  {
    id: 'match',
    index: '03.',
    title: 'Android SMS matches transfer',
    summary:
      'Your paired Android device forwards the incoming Telebirr confirmation SMS. BirrGate parses the amount and reference against pending orders.',
    endpointLabel: 'Verifier API',
    endpointValue: 'POST /api/v1/telebirr/confirm-sms',
    rows: [
      { key: 'Parsed sender', value: 'telebirr', mono: true },
      { key: 'Parsed amount', value: '1,250.00 ETB (exact match)', mono: true },
      { key: 'Parsed reference', value: 'DLG6NG1A6K', mono: true },
      { key: 'Device scope', value: 'Authorized pairing code or Device ID' },
      { key: 'Out-of-order SMS', value: 'Buffered and matched when ref arrives' },
    ],
    note: 'Duplicate references and short-paid amounts are flagged instead of silently marked paid.',
  },
  {
    id: 'deliver',
    index: '04.',
    title: 'Webhook and receipt delivered',
    summary:
      'Once matched, the transaction updates to paid, a verified BG-RCPT receipt is issued, and your server receives a signed webhook.',
    endpointLabel: 'Callback Event',
    endpointValue: 'charge.success',
    rows: [
      { key: 'Signature header', value: 'X-BirrGate-Signature (HMAC-SHA256)', mono: true },
      { key: 'Receipt number', value: 'BG-RCPT-202612-8A4C1F', mono: true },
      { key: 'Printable export', value: '80mm thermal PDF and web receipt' },
      { key: 'Ledger status', value: 'paid · persisted to MongoDB Atlas' },
      { key: 'Redirect check', value: 'Public IP verified · no auto-redirects' },
    ],
    note: 'Your application can also confirm settlement on demand with GET /api/v1/transaction/verify/:txRef.',
  },
];

type CodeTabId = 'initialize' | 'verify' | 'webhook' | 'sms';

const CODE_TABS: ReadonlyArray<{
  id: CodeTabId;
  label: string;
  code: string;
}> = [
  {
    id: 'initialize',
    label: 'Initialize',
    code: `curl -X POST ${PRODUCTION_API_BASE}/transaction/initialize \\
  -H "Authorization: Bearer BG-SECK_LIVE-your_secret_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": "1250.00",
    "currency": "ETB",
    "email": "buyer@example.com",
    "first_name": "Abebe",
    "last_name": "Kebede",
    "project_id": "prj_your_project_id",
    "telebirr_number": "0911000000",
    "telebirr_name": "Your Business Name",
    "callback_url": "https://your-app.example/webhooks/birrgate",
    "return_url": "https://your-app.example/orders/complete"
  }'`,
  },
  {
    id: 'verify',
    label: 'Verify',
    code: `curl -X GET ${PRODUCTION_API_BASE}/transaction/verify/bg_tx_9f4a2c18d7014e22 \\
  -H "Authorization: Bearer BG-SECK_LIVE-your_secret_key"

# Example response excerpt
# {
#   "status": "success",
#   "data": {
#     "tx_ref": "bg_tx_9f4a2c18d7014e22",
#     "amount": 1250,
#     "currency": "ETB",
#     "status": "success",
#     "telebirr_ref": "DLG6NG1A6K"
#   }
# }`,
  },
  {
    id: 'webhook',
    label: 'Webhook',
    code: `import crypto from 'node:crypto';

export function isValidBirrGateWebhook(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const receivedBuf = Buffer.from(signatureHeader, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (receivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

// Read X-BirrGate-Signature (also sent as Chapa-Signature)
// and X-BirrGate-Event ("charge.success" | "charge.mismatch").`,
  },
  {
    id: 'sms',
    label: 'Confirm SMS',
    code: `curl -X POST ${PRODUCTION_API_BASE}/telebirr/confirm-sms \\
  -H "X-Android-Pairing-Code: BG-ANDR-your_pairing_code" \\
  -H "Content-Type: application/json" \\
  -d '{
    "sms_text": "Dear Customer, You have received ETB 1250.00 from Abebe Kebede. Your transaction number is DLG6NG1A6K.",
    "device_id": "bg-dev-counter-01"
  }'

# One authorized device can also authenticate with
# X-Android-Device-ID across multiple bound projects.`,
  },
];

const SECURITY_SPECS = [
  { label: 'Password storage', value: 'Salted scrypt hashing' },
  { label: 'Session tokens', value: 'HMAC-SHA256 · 12-hour expiry' },
  { label: 'API keys', value: 'Hashed at rest · Shown once' },
  { label: 'Webhook delivery', value: 'Signed · Public-IP verified' },
  { label: 'Account access', value: 'Invite-only · Registration disabled' },
  { label: 'Persistence', value: 'MongoDB Atlas · Fail-closed writes' },
] as const;

const FOOTER_LEGAL_LINKS = [
  { href: '/legal/terms', label: 'Terms' },
  { href: '/legal/privacy', label: 'Privacy' },
  { href: '/legal/disclaimer', label: 'Disclaimer' },
  { href: '/legal/refunds', label: 'Refunds' },
  { href: '/legal', label: 'Legal Center' },
] as const;

interface SafePhotoProps {
  src: string;
  alt: string;
  sizes: string;
  fallbackLabel: string;
}

function SafePhoto({ src, alt, sizes, fallbackLabel }: SafePhotoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-[#0C2536] to-emerald-950 flex items-end p-6">
        <p className="text-xs font-medium text-slate-200">{fallbackLabel}</p>
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="object-cover"
    />
  );
}

export function LandingPage() {
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [activeCodeTab, setActiveCodeTab] = useState<CodeTabId>('initialize');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [contactName, setContactName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [projectNote, setProjectNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [preparedRequest, setPreparedRequest] = useState<{
    subject: string;
    body: string;
  } | null>(null);

  const activeStep = FLOW_STEPS[activeStepIndex];
  const currentTab =
    CODE_TABS.find((tab) => tab.id === activeCodeTab) ?? CODE_TABS[0];

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyTextSafely(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    }
  };

  const handlePrepareOnboarding = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const name = contactName.trim();
    const business = businessName.trim();
    const email = workEmail.trim();
    const note = projectNote.trim();

    if (name.length < 2) {
      setFormError('Enter your full name.');
      return;
    }
    if (business.length < 2) {
      setFormError('Enter your business or project name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Enter a valid work email address.');
      return;
    }
    if (note.length < 10) {
      setFormError('Add a short note describing your checkout setup or use case.');
      return;
    }

    const subject = `BirrGate Onboarding Request — ${business}`;
    const body = [
      'Hello Nexgrid Digital Systems,',
      '',
      'I would like to request merchant onboarding for BirrGate.',
      '',
      `Name: ${name}`,
      `Business / Project: ${business}`,
      `Work Email: ${email}`,
      '',
      'Setup details:',
      note,
    ].join('\n');

    setPreparedRequest({ subject, body });
  };

  const mailtoHref = preparedRequest
    ? `mailto:${LEGAL_OPERATOR.contactEmail}?subject=${encodeURIComponent(
        preparedRequest.subject
      )}&body=${encodeURIComponent(preparedRequest.body)}`
    : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative isolate min-h-screen text-slate-100 flex flex-col">
        <EthiopiaBackdrop variant="landing" />

        {/* Top Navigation */}
        <header className="sticky top-0 z-40 glass-dark-bar pt-[env(safe-area-inset-top)]">
          <div className="max-w-[1280px] h-16 mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-8">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-md"
            >
              <span className="w-7 h-7 rounded-md overflow-hidden border border-white/30 bg-white/95 p-0.5 shrink-0 inline-flex items-center justify-center">
                <Image
                  src={LOGO_SRC}
                  alt="BirrGate logo"
                  width={28}
                  height={28}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </span>
              <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                BirrGate
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-7"
            >
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-4 hover:underline decoration-emerald-400/70"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/console"
                className="inline-flex items-center justify-center px-3.5 sm:px-4 py-2 min-h-[40px] sm:min-h-[38px] text-sm font-medium text-white bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/35 glass-cta-emerald rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#06131C]"
              >
                <span className="sm:hidden">{user ? 'Console' : 'Sign In'}</span>
                <span className="hidden sm:inline">{user ? 'Open Console' : 'Merchant Sign In'}</span>
              </Link>
              <button
                type="button"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 text-slate-100 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                {mobileMenuOpen ? (
                  <X className="w-5 h-5" />
                ) : (
                  <Menu className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.nav
                aria-label="Mobile navigation"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="md:hidden glass-dark-strong border-x-0 border-t-0 px-4 py-3 space-y-1 max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain"
              >
                {NAV_LINKS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[44px] flex items-center px-3 py-2.5 text-sm font-medium text-slate-100 hover:text-white hover:bg-white/10 rounded-lg"
                  >
                    {item.label}
                  </a>
                ))}
                <Link
                  href="/mobile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[44px] flex items-center px-3 py-2.5 text-sm font-medium text-slate-100 hover:text-white hover:bg-white/10 rounded-lg"
                >
                  Mobile Companion
                </Link>
              </motion.nav>
            )}
          </AnimatePresence>
        </header>

        <main className="flex-1">
          {/* Section 1: Hero — frames the Ethiopia backdrop on the right while grounding copy in smoked glass */}
          <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-10 sm:pt-10 sm:pb-14 lg:pt-16 lg:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-stretch">
              <div className="lg:col-span-7 glass-dark rounded-2xl p-5 sm:p-10 lg:p-12 flex flex-col justify-center">
                <p className="text-sm font-medium text-emerald-300 tracking-[0.01em]">
                  Telebirr payment gateway · Addis Ababa
                </p>
                <h1 className="font-display text-[clamp(1.85rem,6.5vw,3.75rem)] font-bold tracking-tight leading-[1.08] sm:leading-[1.06] text-balance text-white mt-3.5 sm:mt-4">
                  Accept and verify Telebirr payments automatically.
                </h1>
                <p className="text-[15px] sm:text-lg text-slate-200 leading-relaxed mt-4 sm:mt-5 max-w-xl tracking-[0.005em]">
                  Create hosted ETB checkout links from your console or REST API, and confirm transfers straight from incoming Telebirr SMS messages on your Android phone. Every payment settles directly into your own Telebirr account with zero custodial holding.
                </p>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-x-6 gap-y-3 mt-6 sm:mt-8">
                  <Link
                    href="/console"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] sm:min-h-[44px] text-sm font-medium text-white bg-emerald-600/95 hover:bg-emerald-500 border border-emerald-300/35 glass-cta-emerald rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#06131C]"
                  >
                    Open Merchant Console
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <a
                    href="#developers"
                    className="inline-flex items-center justify-center sm:justify-start gap-1.5 py-2 min-h-[44px] sm:min-h-0 text-sm font-medium text-slate-100 hover:text-white underline underline-offset-4 decoration-white/40 hover:decoration-emerald-300 transition-colors"
                  >
                    Read API example
                  </a>
                </div>

                <p className="text-xs text-slate-300 mt-6 sm:mt-7 leading-relaxed">
                  Non-custodial verification software by {LEGAL_OPERATOR.organization} · Invite-only merchant access
                </p>
              </div>

              <div className="lg:col-span-5 flex flex-col justify-end min-h-0 lg:min-h-[420px]">
                <div className="glass-dark rounded-2xl p-5 sm:p-6">
                  <p className="text-xs font-medium text-emerald-300">
                    Built for Ethiopian digital commerce
                  </p>
                  <dl className="mt-3 border-t border-white/15 divide-y divide-white/12 text-xs sm:text-[13px]">
                    {HERO_HIGHLIGHTS.map((item) => (
                      <div
                        key={item.label}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-0.5 sm:gap-4"
                      >
                        <dt className="text-slate-300 shrink-0">{item.label}</dt>
                        <dd className="text-white font-medium text-left sm:text-right">
                          {item.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </div>

            {/* Full-width 4-column hairline specification strip in frosted glass */}
            <dl className="mt-6 sm:mt-8 lg:mt-10 glass-dark rounded-2xl px-5 py-5 sm:px-8 sm:py-6 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-4 sm:gap-x-6 sm:gap-y-5 lg:gap-0 lg:divide-x lg:divide-white/15">
              {HERO_SPECS.map((spec, idx) => (
                <div
                  key={spec.label}
                  className={idx === 0 ? 'lg:pr-8' : 'lg:px-8'}
                >
                  <dt className="font-display text-lg font-semibold tracking-tight text-white">
                    {spec.label}
                  </dt>
                  <dd className="text-sm text-slate-200/90 mt-1">{spec.detail}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Section 2: How It Works */}
          <section
            id="how-it-works"
            className="border-t border-white/12 py-20 lg:py-24 scroll-mt-16"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-2xl glass-text-shadow">
                <p className="text-sm font-medium text-emerald-300">
                  How It Works
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mt-2 text-balance">
                  Four steps from checkout link to verified receipt.
                </h2>
                <p className="text-base text-slate-100 leading-relaxed mt-3">
                  Select a stage to inspect the exact data path handled between your checkout, your Android verifier, and your backend.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start mt-12">
                <div
                  role="tablist"
                  aria-label="Payment verification flow steps"
                  className="lg:col-span-5 glass-dark rounded-2xl overflow-hidden divide-y divide-white/12"
                >
                  {FLOW_STEPS.map((step, idx) => {
                    const isActive = idx === activeStepIndex;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        role="tab"
                        id={`step-tab-${step.id}`}
                        aria-selected={isActive}
                        aria-controls={`step-panel-${step.id}`}
                        onClick={() => setActiveStepIndex(idx)}
                        className={`w-full text-left py-5 px-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 ${
                          isActive ? 'bg-white/12' : 'hover:bg-white/6'
                        }`}
                      >
                        <div className="flex items-start gap-4">
                          <span
                            className={`font-mono text-sm tabular-nums pt-0.5 shrink-0 ${
                              isActive
                                ? 'text-emerald-300 font-semibold'
                                : 'text-slate-400 font-medium'
                            }`}
                          >
                            {step.index}
                          </span>
                          <div className="min-w-0">
                            <span
                              className={`block font-display text-base font-semibold tracking-tight ${
                                isActive ? 'text-white' : 'text-slate-200'
                              }`}
                            >
                              {step.title}
                            </span>
                            <span className="block text-sm text-slate-300 leading-relaxed mt-1">
                              {step.summary}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="lg:col-span-7">
                  <div className="glass-dark-strong rounded-2xl p-6 sm:p-8">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activeStep.id}
                        role="tabpanel"
                        id={`step-panel-${activeStep.id}`}
                        aria-labelledby={`step-tab-${activeStep.id}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: 'easeOut' }}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-5 border-b border-white/14">
                          <div>
                            <p className="text-xs font-medium text-emerald-300">
                              Step {activeStep.index} {activeStep.endpointLabel}
                            </p>
                            <h3 className="font-display text-xl font-semibold tracking-tight text-white mt-1">
                              {activeStep.title}
                            </h3>
                          </div>
                          <code className="font-mono text-xs text-slate-200 break-all">
                            {activeStep.endpointValue}
                          </code>
                        </div>

                        <dl className="divide-y divide-white/12 mt-2">
                          {activeStep.rows.map((row) => (
                            <div
                              key={row.key}
                              className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 text-sm"
                            >
                              <dt className="sm:col-span-4 text-slate-300">
                                {row.key}
                              </dt>
                              <dd
                                className={`sm:col-span-8 text-white break-all ${
                                  row.mono
                                    ? 'font-mono text-xs sm:text-[13px] tabular-nums'
                                    : 'font-medium'
                                }`}
                              >
                                {row.value}
                              </dd>
                            </div>
                          ))}
                        </dl>

                        <p className="text-xs text-slate-300 leading-relaxed pt-5 mt-2 border-t border-white/14">
                          {activeStep.note}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Core Capabilities */}
          <section
            id="capabilities"
            className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-24 scroll-mt-16"
          >
            <div className="max-w-2xl glass-text-shadow">
              <p className="text-sm font-medium text-emerald-300">
                Capabilities
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mt-2 text-balance">
                Structured for Ethiopian teams running one or many storefronts.
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-12">
              {/* 01. Hosted Telebirr checkout */}
              <article className="lg:col-span-7 glass-dark rounded-2xl overflow-hidden flex flex-col">
                <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] bg-[#092235]/40 border-b border-white/20">
                  <SafePhoto
                    src="/assets/landing/feature-checkout.jpg"
                    alt="Contemporary Ethiopian boutique checkout counter with a smartphone, payment stand, and wrapped kraft parcel"
                    sizes="(min-width: 1024px) 58vw, 100vw"
                    fallbackLabel="Hosted ETB Telebirr checkout"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#071d2c]/45 to-transparent"
                  />
                </div>
                <div className="p-7 sm:p-8 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="font-mono text-xs font-medium text-emerald-300 tabular-nums">
                      01.
                    </p>
                    <h3 className="font-display text-xl font-semibold tracking-tight text-white mt-2">
                      Hosted Telebirr checkout
                    </h3>
                    <p className="text-sm sm:text-base text-slate-200 leading-relaxed mt-2.5">
                      Send buyers to a clean, mobile-ready ETB checkout page displaying your exact Telebirr account details, one-tap copy controls, reference submission, live status updates, and automatic return redirects.
                    </p>
                  </div>
                </div>
              </article>

              {/* 02. Android SMS verifier */}
              <article className="lg:col-span-5 glass-dark rounded-2xl p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <p className="font-mono text-xs font-medium text-emerald-300 tabular-nums">
                      02.
                    </p>
                    <Smartphone className="w-4 h-4 text-slate-300" />
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-tight text-white mt-2">
                    Android SMS verifier
                  </h3>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed mt-2.5">
                    Pair dedicated project codes or bind a single authorized Android Device ID across multiple storefronts. Incoming Telebirr alerts match automatically even when an SMS arrives before the buyer submits their reference.
                  </p>

                  <dl className="mt-8 border-t border-white/14 divide-y divide-white/12 text-sm">
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">Auth headers</dt>
                      <dd className="font-mono text-xs text-white">
                        Pairing code or Device ID
                      </dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">Multi-project device</dt>
                      <dd className="text-white font-medium">Supported</dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">Early SMS handling</dt>
                      <dd className="text-white font-medium">
                        Queued reconciliation
                      </dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">Amount validation</dt>
                      <dd className="text-white font-medium">
                        Strict ETB comparison
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-6 mt-4">
                  <Link
                    href="/mobile"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-300 hover:text-emerald-200 transition-colors"
                  >
                    Open mobile companion
                    <ArrowUpRight className="w-4 h-4" />
                  </Link>
                </div>
              </article>

              {/* 03. Project governance and approvals */}
              <article className="lg:col-span-5 glass-dark rounded-2xl p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <p className="font-mono text-xs font-medium text-emerald-300 tabular-nums">
                      03.
                    </p>
                    <KeyRound className="w-4 h-4 text-slate-300" />
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-tight text-white mt-2">
                    Project governance and approvals
                  </h3>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed mt-2.5">
                    Separate test and live environments under Master Administrator oversight. Operator-created projects stay queued for review until approved, keeping secret key issuance, rotation, and account access strictly controlled.
                  </p>

                  <dl className="mt-8 border-t border-white/14 divide-y divide-white/12 text-sm">
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">Account creation</dt>
                      <dd className="text-white font-medium">
                        Master Administrator only
                      </dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">New project gate</dt>
                      <dd className="text-white font-medium">
                        Explicit approval required
                      </dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">Secret key reveal</dt>
                      <dd className="text-white font-medium">
                        One-time claim window
                      </dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-300">Credential rotation</dt>
                      <dd className="text-white font-medium">
                        Instant revoke and reissue
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-6 mt-4">
                  <Link
                    href="/console"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-300 hover:text-emerald-200 transition-colors"
                  >
                    Open merchant console
                    <ArrowUpRight className="w-4 h-4" />
                  </Link>
                </div>
              </article>

              {/* 04. Receipts and persistent ledger */}
              <article className="lg:col-span-7 glass-dark rounded-2xl overflow-hidden flex flex-col">
                <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] bg-[#092235]/40 border-b border-white/20">
                  <SafePhoto
                    src="/assets/landing/feature-architecture.jpg"
                    alt="Modern glass and concrete commercial building facade in Addis Ababa with deep emerald and navy reflections"
                    sizes="(min-width: 1024px) 58vw, 100vw"
                    fallbackLabel="Verified receipts and MongoDB-backed ledger"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#071d2c]/45 to-transparent"
                  />
                </div>
                <div className="p-7 sm:p-8 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="font-mono text-xs font-medium text-emerald-300 tabular-nums">
                      04.
                    </p>
                    <h3 className="font-display text-xl font-semibold tracking-tight text-white mt-2">
                      Receipts and persistent ledger
                    </h3>
                    <p className="text-sm sm:text-base text-slate-200 leading-relaxed mt-2.5">
                      Every verified payment receives a unique <code className="font-mono text-[13px] text-white">BG-RCPT-*</code> receipt with 80mm thermal PDF export and a locked verification disclaimer. Transactions, SMS logs, webhook records, and projects persist in MongoDB Atlas.
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </section>

          {/* Section 4: Built for Developers */}
          <section
            id="developers"
            className="bg-[#040E17]/38 border-y border-white/12 py-20 lg:py-24 scroll-mt-16"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
                <div className="lg:col-span-5 glass-dark rounded-2xl p-7 sm:p-8">
                  <p className="text-sm font-medium text-emerald-300">
                    Developers
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mt-2 text-balance">
                    Standard HTTP endpoints, predictable payloads.
                  </h2>
                  <p className="text-base text-slate-200 leading-relaxed mt-4">
                    Integrate websites, custom storefronts, or internal billing tools using familiar initialize and verify endpoints locked to ETB Telebirr. Webhook payloads are signed with HMAC-SHA256 using your project secret.
                  </p>

                  <dl className="mt-8 border-t border-white/14 divide-y divide-white/12 text-xs sm:text-[13px]">
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="font-mono text-emerald-300 shrink-0">POST</dt>
                      <dd className="font-mono text-slate-100 text-right break-all">
                        /api/v1/transaction/initialize
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="font-mono text-slate-300 shrink-0">GET</dt>
                      <dd className="font-mono text-slate-100 text-right break-all">
                        /api/v1/transaction/verify/:txRef
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="font-mono text-emerald-300 shrink-0">POST</dt>
                      <dd className="font-mono text-slate-100 text-right break-all">
                        /api/v1/telebirr/confirm-sms
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="font-mono text-slate-300 shrink-0">HMAC</dt>
                      <dd className="font-mono text-slate-100 text-right break-all">
                        X-BirrGate-Signature
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="lg:col-span-7 min-w-0">
                  <div className="glass-dark-strong rounded-2xl overflow-hidden">
                    <div className="flex items-center justify-between gap-4 px-4 sm:px-5 border-b border-white/14">
                      <div
                        role="tablist"
                        aria-label="API code examples"
                        className="flex items-center gap-1 overflow-x-auto"
                      >
                        {CODE_TABS.map((tab) => {
                          const isActive = tab.id === activeCodeTab;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              role="tab"
                              id={`code-tab-${tab.id}`}
                              aria-selected={isActive}
                              aria-controls={`code-panel-${tab.id}`}
                              onClick={() => setActiveCodeTab(tab.id)}
                              className={`relative px-3 py-3.5 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:text-white ${
                                isActive
                                  ? 'text-white'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {tab.label}
                              {isActive && (
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-x-3 bottom-0 h-0.5 bg-emerald-400"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopy(`code-${currentTab.id}`, currentTab.code)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:text-white bg-white/8 hover:bg-white/16 border border-white/20 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedKey === `code-${currentTab.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>

                    <div
                      role="tabpanel"
                      id={`code-panel-${currentTab.id}`}
                      aria-labelledby={`code-tab-${currentTab.id}`}
                      className="p-5 sm:p-6 overflow-x-auto"
                    >
                      <pre className="font-mono text-[12.5px] sm:text-[13px] leading-relaxed text-slate-100">
                        <code>{currentTab.code}</code>
                      </pre>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 5: Security & Access */}
          <section
            id="security"
            className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-24 scroll-mt-16"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              <div className="lg:col-span-5 glass-text-shadow">
                <p className="text-sm font-medium text-emerald-300">
                  Security and access
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mt-2 text-balance">
                  Strict boundaries from sign-in to webhook delivery.
                </h2>
                <p className="text-base text-slate-100 leading-relaxed mt-4">
                  Every API route enforces session or key validation before touching workspace state. Secrets are scoped to authorized owners and the Master Administrator, login attempts are rate-limited, and database writes confirm persistence before reporting success.
                </p>
              </div>

              <div className="lg:col-span-7">
                <dl className="glass-dark rounded-2xl px-6 sm:px-8 divide-y divide-white/12">
                  {SECURITY_SPECS.map((item) => (
                    <div
                      key={item.label}
                      className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline"
                    >
                      <dt className="sm:col-span-5 text-sm font-medium text-slate-300">
                        {item.label}
                      </dt>
                      <dd className="sm:col-span-7 text-sm sm:text-base font-medium text-white">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            {/* Request merchant onboarding */}
            <div className="mt-16 lg:mt-20 glass-dark-strong rounded-2xl p-7 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-5 space-y-5">
                <div className="inline-flex items-center gap-2 text-emerald-300">
                  <ShieldCheck className="w-4 h-4" />
                  <span className="text-sm font-medium">
                    Request merchant onboarding
                  </span>
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                  Ready to connect your Telebirr account?
                </h3>
                <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                  Public sign-up is disabled to keep operator access audited. Already provisioned? Sign in directly to the console. Otherwise, prepare an onboarding note for {LEGAL_OPERATOR.organization}.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <Link
                    href="/console"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-emerald-600/95 hover:bg-emerald-500 border border-emerald-300/35 glass-cta-emerald rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#06131C]"
                  >
                    {user ? 'Open Console' : 'Sign In to Console'}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    href="/mobile"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-100 hover:text-white underline underline-offset-4 decoration-white/35 hover:decoration-emerald-300 transition-colors"
                  >
                    Open Mobile Companion
                  </Link>
                </div>

                <p className="text-xs text-slate-300 pt-2">
                  Direct email:{' '}
                  <a
                    href={`mailto:${LEGAL_OPERATOR.contactEmail}`}
                    className="font-mono text-white hover:text-emerald-300 underline underline-offset-2"
                  >
                    {LEGAL_OPERATOR.contactEmail}
                  </a>
                </p>
              </div>

              <div className="lg:col-span-7">
                {preparedRequest ? (
                  <div className="border-t border-white/14 pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10 space-y-5">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Onboarding message ready to send
                      </p>
                      <p className="text-xs text-slate-300 mt-1">
                        Open your email client with the draft pre-filled, or copy the text below and send it to {LEGAL_OPERATOR.contactEmail}.
                      </p>
                    </div>

                    <div className="border-y border-white/14 py-4 space-y-2 text-xs">
                      <p className="text-slate-300">
                        To:{' '}
                        <span className="font-mono text-white">
                          {LEGAL_OPERATOR.contactEmail}
                        </span>
                      </p>
                      <p className="text-slate-300">
                        Subject:{' '}
                        <span className="text-white font-medium">
                          {preparedRequest.subject}
                        </span>
                      </p>
                      <pre className="pt-2 font-sans text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">
                        {preparedRequest.body}
                      </pre>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {mailtoHref && (
                        <a
                          href={mailtoHref}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-emerald-600/95 hover:bg-emerald-500 border border-emerald-300/35 glass-cta-emerald rounded-lg transition-colors"
                        >
                          <Mail className="w-4 h-4" />
                          Open in email app
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'onboarding-draft',
                            `To: ${LEGAL_OPERATOR.contactEmail}\nSubject: ${preparedRequest.subject}\n\n${preparedRequest.body}`
                          )
                        }
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-white/10 hover:bg-white/18 border border-white/22 rounded-lg transition-colors"
                      >
                        {copiedKey === 'onboarding-draft' ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-300" />
                            Copied request
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            Copy request
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreparedRequest(null)}
                        className="px-2 py-2 text-sm font-medium text-slate-200 hover:text-white transition-colors"
                      >
                        Edit details
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handlePrepareOnboarding}
                    noValidate
                    className="border-t border-white/14 pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10 space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="onboarding-name"
                          className="block text-xs font-medium text-slate-200 mb-1.5"
                        >
                          Full name
                        </label>
                        <input
                          id="onboarding-name"
                          type="text"
                          autoComplete="name"
                          required
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          placeholder="Abebe Kebede"
                          className="w-full px-3.5 py-2.5 text-sm glass-dark-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="onboarding-business"
                          className="block text-xs font-medium text-slate-200 mb-1.5"
                        >
                          Business name
                        </label>
                        <input
                          id="onboarding-business"
                          type="text"
                          autoComplete="organization"
                          required
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder="Your Company PLC"
                          className="w-full px-3.5 py-2.5 text-sm glass-dark-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="onboarding-email"
                        className="block text-xs font-medium text-slate-200 mb-1.5"
                      >
                        Work email
                      </label>
                      <input
                        id="onboarding-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={workEmail}
                        onChange={(e) => setWorkEmail(e.target.value)}
                        placeholder="you@company.et"
                        className="w-full px-3.5 py-2.5 text-sm glass-dark-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="onboarding-note"
                        className="block text-xs font-medium text-slate-200 mb-1.5"
                      >
                        Short note
                      </label>
                      <textarea
                        id="onboarding-note"
                        rows={3}
                        required
                        value={projectNote}
                        onChange={(e) => setProjectNote(e.target.value)}
                        placeholder="Describe your website, app, or how many Telebirr projects you plan to connect."
                        className="w-full px-3.5 py-2.5 text-sm glass-dark-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400 resize-y"
                      />
                    </div>

                    {formError && (
                      <p role="alert" className="text-xs font-medium text-rose-300">
                        {formError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <button
                        type="submit"
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] sm:min-h-[44px] text-sm font-medium text-slate-950 bg-white/95 hover:bg-white rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#06131C]"
                      >
                        Prepare onboarding email
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <span className="text-xs text-slate-300">
                        Formats a draft — nothing is stored.
                      </span>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer className="glass-dark-strong border-x-0 border-b-0 py-12">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-8">
              <div className="space-y-3 max-w-md">
                <Link href="/" className="inline-flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-md overflow-hidden border border-white/30 bg-white/95 p-0.5 shrink-0 inline-flex items-center justify-center">
                    <Image
                      src={LOGO_SRC}
                      alt="BirrGate"
                      width={28}
                      height={28}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </span>
                  <span className="font-display text-base font-bold tracking-tight text-white">
                    BirrGate
                  </span>
                </Link>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {LEGAL_OPERATOR.organization} · {LEGAL_OPERATOR.city}, Ethiopia · Independent Telebirr verification software.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-8 sm:gap-14 text-xs">
                <div className="space-y-2.5">
                  <p className="font-semibold text-white">Platform</p>
                  <nav aria-label="Footer platform links" className="flex flex-col gap-2">
                    {NAV_LINKS.map((item) => (
                      <a
                        key={item.href}
                        href={item.href}
                        className="text-slate-300 hover:text-white transition-colors"
                      >
                        {item.label}
                      </a>
                    ))}
                    <Link
                      href="/console"
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      Merchant Console
                    </Link>
                    <Link
                      href="/mobile"
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      Mobile Companion
                    </Link>
                  </nav>
                </div>

                <div className="space-y-2.5">
                  <p className="font-semibold text-white">Legal</p>
                  <nav aria-label="Footer legal links" className="flex flex-col gap-2">
                    {FOOTER_LEGAL_LINKS.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="text-slate-300 hover:text-white transition-colors"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </nav>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-white/14 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300">
              <p>
                {LEGAL_OPERATOR.brand} is operated by {LEGAL_OPERATOR.organization} and is not affiliated with Ethio telecom or Telebirr. {LEGAL_OPERATOR.brand} does not hold customer or merchant funds.
              </p>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
