'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Hourglass,
  XCircle,
} from 'lucide-react';
import type { SmsMatchStatus, TransactionStatus } from '@/lib/types';

export function TransactionStatusText({ status }: { status: TransactionStatus }) {
  switch (status) {
    case 'paid':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Paid
        </span>
      );
    case 'submitted_for_confirmation':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Hourglass className="w-3.5 h-3.5 shrink-0" />
          Pending SMS Check
        </span>
      );
    case 'awaiting_payment':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Awaiting Telebirr
        </span>
      );
    case 'amount_mismatch':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Amount Mismatch
        </span>
      );
    case 'failed':
    case 'expired':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          {status === 'expired' ? 'Expired' : 'Failed'}
        </span>
      );
  }
}

export function SmsMatchStatusText({ status }: { status: SmsMatchStatus }) {
  switch (status) {
    case 'matched':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Matched & Confirmed
        </span>
      );
    case 'amount_mismatch':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Amount Mismatch
        </span>
      );
    case 'duplicate':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Duplicate Ref
        </span>
      );
    case 'ref_not_found':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          No Matching Order
        </span>
      );
    case 'parse_error':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          Unrecognized SMS
        </span>
      );
  }
}
