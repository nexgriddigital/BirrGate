import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { LegalDocumentShell } from '@/components/LegalDocumentShell';
import { PrintLegalButton } from '@/components/PrintLegalButton';
import {
  LEGAL_OPERATOR,
  LEGAL_VERSION,
  getAdjacentLegalDocuments,
  getAllLegalSlugs,
  getLegalDocumentBySlug,
} from '@/lib/legal-documents';

export const dynamicParams = false;

export function generateStaticParams() {
  return getAllLegalSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const doc = getLegalDocumentBySlug(slug);
  if (!doc) {
    return { title: 'Document Not Found — BirrGate Legal' };
  }
  return {
    title: `${doc.title} — BirrGate Legal`,
    description: doc.summary,
  };
}

export default async function LegalDocumentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doc = getLegalDocumentBySlug(slug);
  if (!doc) {
    notFound();
  }

  const { prev, next } = getAdjacentLegalDocuments(doc.slug);

  return (
    <LegalDocumentShell activeSlug={doc.slug} sections={doc.sections}>
      <div className="space-y-10">
        <header className="pb-8 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium text-slate-500 tabular-nums">
              {doc.audience} · Version {LEGAL_VERSION} · Last updated {doc.lastUpdated}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              {doc.title}
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              {doc.summary}
            </p>
          </div>
          <PrintLegalButton />
        </header>

        <div className="space-y-9 max-w-[68ch]">
          {doc.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-24 space-y-3"
            >
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                {section.heading}
              </h2>
              {section.paragraphs.map((paragraph, idx) => (
                <p
                  key={idx}
                  className="text-[15px] text-slate-700 leading-[1.7]"
                >
                  {paragraph}
                </p>
              ))}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-2 text-[15px] text-slate-700 leading-[1.65] pt-1">
                  {section.bullets.map((bullet, idx) => (
                    <li key={idx}>{bullet}</li>
                  ))}
                </ul>
              )}
              {section.callout && (
                <blockquote className="mt-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-800 leading-relaxed">
                  {section.callout}
                </blockquote>
              )}
            </section>
          ))}
        </div>

        <div className="pt-6 border-t border-slate-200 text-xs text-slate-500">
          Questions about this document? Contact {LEGAL_OPERATOR.organization} at{' '}
          <a
            href={`mailto:${LEGAL_OPERATOR.contactEmail}`}
            className="text-emerald-800 hover:underline underline-offset-2 font-medium"
          >
            {LEGAL_OPERATOR.contactEmail}
          </a>
          .
        </div>

        <nav
          aria-label="Adjacent legal documents"
          className="no-print pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          {prev ? (
            <Link
              href={`/legal/${prev.slug}`}
              className="group p-4 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex flex-col gap-1"
            >
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <ArrowLeft className="w-3.5 h-3.5" />
                Previous
              </span>
              <span className="text-sm font-semibold text-slate-900 group-hover:text-emerald-800">
                {prev.title}
              </span>
            </Link>
          ) : (
            <Link
              href="/legal"
              className="group p-4 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex flex-col gap-1"
            >
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </span>
              <span className="text-sm font-semibold text-slate-900 group-hover:text-emerald-800">
                Legal Center Overview
              </span>
            </Link>
          )}

          {next ? (
            <Link
              href={`/legal/${next.slug}`}
              className="group p-4 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex flex-col sm:items-end gap-1"
            >
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                Next
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
              <span className="text-sm font-semibold text-slate-900 group-hover:text-emerald-800">
                {next.title}
              </span>
            </Link>
          ) : (
            <Link
              href="/legal"
              className="group p-4 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex flex-col sm:items-end gap-1"
            >
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                All policies
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
              <span className="text-sm font-semibold text-slate-900 group-hover:text-emerald-800">
                Legal Center Overview
              </span>
            </Link>
          )}
        </nav>
      </div>
    </LegalDocumentShell>
  );
}
