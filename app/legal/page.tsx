import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { LegalDocumentShell } from '@/components/LegalDocumentShell';
import { PrintLegalButton } from '@/components/PrintLegalButton';
import {
  LEGAL_DOCUMENTS,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_OPERATOR,
  LEGAL_VERSION,
} from '@/lib/legal-documents';

export const metadata: Metadata = {
  title: 'Legal & Compliance Center — BirrGate',
  description:
    'Terms of Service, Privacy and SMS Data Policy, Regulatory Disclaimer, Refund Policy, Acceptable Use Policy, and Android SMS Disclosure for BirrGate.',
};

const ENTITY_ROWS = [
  { label: 'Platform name', value: LEGAL_OPERATOR.brand },
  { label: 'Operator', value: LEGAL_OPERATOR.organization },
  { label: 'Jurisdiction', value: `${LEGAL_OPERATOR.city}, ${LEGAL_OPERATOR.country}` },
  { label: 'Operational contact', value: LEGAL_OPERATOR.contactEmail },
  { label: 'Registration status', value: LEGAL_OPERATOR.entityStatus },
  { label: 'Commercial registration / trade license', value: LEGAL_OPERATOR.tradeLicense },
  { label: 'Tax Identification Number (TIN)', value: LEGAL_OPERATOR.tin },
  { label: 'Registered business address', value: LEGAL_OPERATOR.registeredAddress },
] as const;

export default function LegalCenterPage() {
  return (
    <LegalDocumentShell activeSlug="overview">
      <div className="space-y-10">
        <header className="pb-8 border-b border-slate-300/60 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium text-slate-500 tabular-nums">
              {LEGAL_OPERATOR.organization} · Version {LEGAL_VERSION} · Effective {LEGAL_EFFECTIVE_DATE}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              Legal &amp; Compliance Center
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Starter legal policies governing how {LEGAL_OPERATOR.brand} operates as an independent, non-custodial Telebirr checkout and SMS verification platform in Ethiopia.
            </p>
          </div>
          <PrintLegalButton label="Print overview" />
        </header>

        <section aria-labelledby="documents-heading" className="space-y-4">
          <h2
            id="documents-heading"
            className="text-lg font-semibold tracking-tight text-slate-900"
          >
            Published Policies
          </h2>
          <div className="divide-y divide-slate-300/60 border-t border-b border-slate-300/60">
            {LEGAL_DOCUMENTS.map((doc, index) => (
              <Link
                key={doc.slug}
                href={`/legal/${doc.slug}`}
                className="group py-5 flex items-start justify-between gap-6 transition-colors hover:bg-white/55 -mx-3 px-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs text-slate-500 tabular-nums">
                    {String(index + 1).padStart(2, '0')} · {doc.audience} · {doc.sections.length} sections
                  </p>
                  <h3 className="text-base font-semibold text-slate-900 group-hover:text-emerald-800 transition-colors">
                    {doc.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-[65ch]">
                    {doc.summary}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-6" />
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="entity-heading" className="space-y-4">
          <div className="space-y-1">
            <h2
              id="entity-heading"
              className="text-lg font-semibold tracking-tight text-slate-900"
            >
              Operator &amp; Registration Details
            </h2>
            <p className="text-sm text-slate-600 max-w-[65ch]">
              Replace the pending registration fields below with your verified business registration, TIN, and registered office address before accepting live public payments.
            </p>
          </div>
          <div className="overflow-x-auto border-t border-b border-slate-300/60">
            <dl className="divide-y divide-slate-300/60 text-sm">
              {ENTITY_ROWS.map((row) => (
                <div
                  key={row.label}
                  className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-6"
                >
                  <dt className="font-medium text-slate-600">{row.label}</dt>
                  <dd className="sm:col-span-2 text-slate-900 break-words">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </div>
    </LegalDocumentShell>
  );
}
