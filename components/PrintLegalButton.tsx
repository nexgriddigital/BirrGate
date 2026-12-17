'use client';

import React from 'react';
import { Printer } from 'lucide-react';

export function PrintLegalButton({ label = 'Print document' }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print self-start min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
    >
      <Printer className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
