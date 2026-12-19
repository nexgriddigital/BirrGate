import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  LEGAL_DOCUMENTS,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_OPERATOR,
  LEGAL_TEMPLATE_NOTICE,
  LEGAL_VERSION,
  type LegalDocumentSlug,
  type LegalSection,
} from '@/lib/legal-documents';
import { EthiopiaBackdrop } from './EthiopiaBackdrop';

interface LegalDocumentShellProps {
  activeSlug: LegalDocumentSlug | 'overview';
  sections?: LegalSection[];
  children: React.ReactNode;
}

const TOP_NAV_ITEMS: Array<{ href: string; label: string; key: LegalDocumentSlug | 'overview' }> = [
  { href: '/legal', label: 'Overview', key: 'overview' },
  { href: '/legal/terms', label: 'Terms', key: 'terms' },
  { href: '/legal/privacy', label: 'Privacy', key: 'privacy' },
  { href: '/legal/disclaimer', label: 'Disclaimer', key: 'disclaimer' },
  { href: '/legal/refunds', label: 'Refunds', key: 'refunds' },
];

export function LegalDocumentShell({
  activeSlug,
  sections,
  children,
}: LegalDocumentShellProps) {
  return (
    <div className="relative isolate min-h-screen bg-transparent text-slate-900 flex flex-col">
      <EthiopiaBackdrop variant="console" />
      {/* Sticky single-row top bar (56px, 3 zones) */}
      <header className="no-print sticky top-0 z-30 glass-bar pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1200px] h-14 mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-md"
          >
            <span className="w-7 h-7 rounded-lg overflow-hidden border border-white/80 bg-white/95 p-0.5 shrink-0">
              <Image
                src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
                alt=""
                aria-hidden="true"
                width={28}
                height={28}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </span>
            <span>{LEGAL_OPERATOR.brand}</span>
          </Link>

          <nav
            aria-label="Primary legal navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {TOP_NAV_ITEMS.map((item) => {
              const isActive = activeSlug === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 underline-offset-4 ${
                    isActive
                      ? 'text-emerald-800 underline decoration-emerald-700 decoration-2'
                      : 'text-slate-600 hover:text-slate-900 hover:underline'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="shrink-0">
            <Link
              href="/console"
              className="min-h-[38px] inline-flex items-center justify-center px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 glass-cta-emerald rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
            >
              Back to Console
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile horizontal document switcher */}
      <nav
        aria-label="Legal documents"
        className="no-print lg:hidden glass-subbar overflow-x-auto scrollbar-none"
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex items-center gap-1.5 py-2">
          <Link
            href="/legal"
            aria-current={activeSlug === 'overview' ? 'page' : undefined}
            className={`min-h-[40px] inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSlug === 'overview'
                ? 'bg-emerald-50/80 text-emerald-900 border border-emerald-200/70'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            Overview
          </Link>
          {LEGAL_DOCUMENTS.map((doc) => {
            const isActive = activeSlug === doc.slug;
            return (
              <Link
                key={doc.slug}
                href={`/legal/${doc.slug}`}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[40px] inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-emerald-50/80 text-emerald-900 border border-emerald-200/70'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                {doc.shortTitle}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Main container */}
      <div className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        <div className="flex flex-col lg:flex-row lg:items-start gap-8 lg:gap-10">
          {/* Desktop sticky sidebar */}
          <aside className="no-print hidden lg:block w-[248px] shrink-0 sticky top-24 space-y-8">
            <nav aria-label="Legal documents directory" className="space-y-1.5">
              <p className="px-3 text-xs font-semibold text-slate-500 mb-2">
                Legal Center
              </p>
              <Link
                href="/legal"
                aria-current={activeSlug === 'overview' ? 'page' : undefined}
                className={`block px-3 py-2 text-sm rounded-lg transition-colors ${
                  activeSlug === 'overview'
                    ? 'glass-surface text-emerald-900 font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/55'
                }`}
              >
                Overview
              </Link>
              {LEGAL_DOCUMENTS.map((doc) => {
                const isActive = activeSlug === doc.slug;
                return (
                  <Link
                    key={doc.slug}
                    href={`/legal/${doc.slug}`}
                    aria-current={isActive ? 'page' : undefined}
                    className={`block px-3 py-2 text-sm rounded-lg transition-colors leading-snug ${
                      isActive
                        ? 'glass-surface text-emerald-900 font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/55'
                    }`}
                  >
                    {doc.title}
                  </Link>
                );
              })}
            </nav>

            {sections && sections.length > 0 && (
              <nav
                aria-label="On this page"
                className="pt-6 border-t border-slate-300/60 space-y-1"
              >
                <p className="px-3 text-xs font-semibold text-slate-500 mb-2">
                  On this page
                </p>
                {sections.map((section) => (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className="block px-3 py-1.5 text-xs text-slate-600 hover:text-emerald-800 transition-colors leading-snug"
                  >
                    {section.heading}
                  </a>
                ))}
              </nav>
            )}
          </aside>

          {/* Primary reading surface */}
          <main className="min-w-0 flex-1 space-y-6">
            <div
              role="note"
              className="no-print bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-xl p-4 sm:p-5 text-xs sm:text-[13px] text-amber-950 leading-relaxed"
            >
              {LEGAL_TEMPLATE_NOTICE}
            </div>

            <article
              id="birrgate-printable-legal"
              className="glass-surface-strong rounded-2xl p-5 sm:p-10"
            >
              {children}
            </article>
          </main>
        </div>
      </div>

      {/* Quiet bottom footer */}
      <footer className="no-print glass-bar-bottom">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            {LEGAL_OPERATOR.brand} · {LEGAL_OPERATOR.organization} · {LEGAL_OPERATOR.city}, Ethiopia
          </p>
          <p className="tabular-nums">
            Version {LEGAL_VERSION} · Updated {LEGAL_EFFECTIVE_DATE}
          </p>
        </div>
      </footer>
    </div>
  );
}
