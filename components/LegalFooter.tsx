import React from 'react';
import Link from 'next/link';
import { LEGAL_OPERATOR } from '@/lib/legal-documents';

interface LegalFooterProps {
  compact?: boolean;
  showBrand?: boolean;
  tone?: 'light' | 'dark';
  className?: string;
}

const FOOTER_LINKS = [
  { href: '/legal/terms', label: 'Terms' },
  { href: '/legal/privacy', label: 'Privacy' },
  { href: '/legal/disclaimer', label: 'Disclaimer' },
  { href: '/legal/refunds', label: 'Refunds' },
  { href: '/legal', label: 'Legal Center' },
] as const;

export function LegalFooter({
  compact = false,
  showBrand = true,
  tone = 'light',
  className = '',
}: LegalFooterProps) {
  const isDark = tone === 'dark';

  if (compact) {
    return (
      <footer
        className={`text-center text-[11px] space-y-1.5 ${
          isDark ? 'text-slate-300' : 'text-slate-500'
        } ${className}`}
      >
        {showBrand && (
          <p className={isDark ? 'text-slate-300/85' : 'text-slate-400'}>
            {LEGAL_OPERATOR.brand} · {LEGAL_OPERATOR.organization}
          </p>
        )}
        <nav
          aria-label="Legal links"
          className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1"
        >
          {FOOTER_LINKS.map((item, idx) => (
            <React.Fragment key={item.href}>
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className={isDark ? 'text-slate-400/70' : 'text-slate-300'}
                >
                  ·
                </span>
              )}
              <Link
                href={item.href}
                className={`hover:underline underline-offset-2 transition-colors whitespace-nowrap ${
                  isDark
                    ? 'text-slate-200 hover:text-white'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.label}
              </Link>
            </React.Fragment>
          ))}
        </nav>
      </footer>
    );
  }

  return (
    <footer
      className={`${isDark ? 'glass-dark-bar border-t border-white/15 border-b-0' : 'glass-bar-bottom'} ${className}`}
    >
      <div
        className={`max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs ${
          isDark ? 'text-slate-300' : 'text-slate-600'
        }`}
      >
        <p className="text-center sm:text-left">
          {LEGAL_OPERATOR.brand} · {LEGAL_OPERATOR.organization} · Independent Telebirr verification software
        </p>
        <nav
          aria-label="Legal links"
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1"
        >
          {FOOTER_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`hover:underline underline-offset-2 transition-colors whitespace-nowrap ${
                isDark
                  ? 'text-slate-200 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
