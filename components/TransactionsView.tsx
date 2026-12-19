'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Lock,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { copyTextSafely } from '@/lib/clipboard';
import { formatEtb } from '@/lib/api-keys';
import {
  RECEIPT_DISCLAIMER,
  issueVerifiedReceipt,
} from '@/lib/receipts';
import { downloadReceiptPdf } from '@/lib/receipt-pdf';
import { TransactionStatusText } from './StatusIndicator';
import type {
  MerchantProject,
  ReceiptRecord,
  TransactionRecord,
  TransactionStatus,
} from '@/lib/types';

interface TransactionsViewProps {
  projects: MerchantProject[];
  transactions: TransactionRecord[];
  receipts: ReceiptRecord[];
  selectedTx: TransactionRecord | null;
  onSelectTx: (tx: TransactionRecord | null) => void;
  onOpenNewPayment: () => void;
  onSendToAndroidVerifier: (tx: TransactionRecord) => void;
  onOpenReceipt: (tx: TransactionRecord) => void;
}

const STATUS_TABS: { id: 'all' | TransactionStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'awaiting_payment', label: 'Awaiting Payment' },
  { id: 'submitted_for_confirmation', label: 'Submitted Ref' },
  { id: 'paid', label: 'Paid' },
  { id: 'amount_mismatch', label: 'Mismatch' },
];

export function TransactionsView({
  projects,
  transactions,
  receipts,
  selectedTx,
  onSelectTx,
  onOpenNewPayment,
  onSendToAndroidVerifier,
  onOpenReceipt,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!selectedTx) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSelectTx(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedTx, onSelectTx]);

  const receiptByTxRef = useMemo(() => {
    const map = new Map<string, ReceiptRecord>();
    for (const r of receipts) {
      map.set(r.txRef, r);
    }
    return map;
  }, [receipts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (projectFilter !== 'all' && tx.projectId !== projectFilter) return false;
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (!q) return true;
      const rcpt = receiptByTxRef.get(tx.txRef);
      return (
        tx.txRef.toLowerCase().includes(q) ||
        tx.customerName.toLowerCase().includes(q) ||
        (tx.telebirrRefNumber || '').toLowerCase().includes(q) ||
        (rcpt?.receiptNumber || '').toLowerCase().includes(q) ||
        tx.projectName.toLowerCase().includes(q)
      );
    });
  }, [transactions, receiptByTxRef, search, projectFilter, statusFilter]);

  const getCheckoutPath = (tx: TransactionRecord) =>
    tx.checkoutToken
      ? `/pay/${tx.txRef}?session=${encodeURIComponent(tx.checkoutToken)}`
      : `/pay/${tx.txRef}`;

  const copyCheckoutUrl = async (tx: TransactionRecord) => {
    const url = `${window.location.origin}${getCheckoutPath(tx)}`;
    const ok = await copyTextSafely(url);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const resolveDrawerReceipt = (tx: TransactionRecord): ReceiptRecord | null => {
    if (tx.status !== 'paid') return null;
    const existing = receiptByTxRef.get(tx.txRef);
    if (existing) return existing;
    try {
      return issueVerifiedReceipt(tx);
    } catch {
      return null;
    }
  };

  const selectedReceipt = selectedTx ? resolveDrawerReceipt(selectedTx) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Telebirr Transactions & Receipts
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect initialized checkout links, customer Telebirr reference numbers, and verified internal payment receipts.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewPayment}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Create Payment Link
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 glass-surface rounded-xl p-3.5 sm:p-4">
        <div className="flex overflow-x-auto sm:flex-wrap scrollbar-none items-center gap-1 p-1 bg-slate-900/5 border border-white/60 rounded-lg">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-white/90 text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search receipt #, txRef, Telebirr ref..."
              aria-label="Search transactions and receipts"
              className="w-full sm:w-72 min-h-[42px] sm:min-h-0 pl-9 pr-3 py-2 text-xs glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter by project"
            className="min-h-[42px] sm:min-h-0 px-3 py-2 text-xs glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="glass-surface rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">
              No matching Telebirr transactions
            </p>
            <p className="text-xs text-slate-500">
              Try clearing your filter or create a new payment link.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Transaction Cards */}
            <div className="md:hidden divide-y divide-slate-300/55">
              {filtered.map((tx) => {
                const receipt = receiptByTxRef.get(tx.txRef);
                return (
                  <div key={tx.txRef} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {tx.customerName}
                        </p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {tx.projectName} · <span className="font-mono">{tx.txRef}</span>
                        </p>
                      </div>
                      <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 whitespace-nowrap shrink-0">
                        {formatEtb(tx.amount)} ETB
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <TransactionStatusText status={tx.status} />
                      <div className="flex items-center gap-2 font-mono text-slate-600">
                        {tx.telebirrRefNumber && <span>Ref {tx.telebirrRefNumber}</span>}
                        {tx.status === 'paid' && receipt && (
                          <span className="text-emerald-800 font-semibold">
                            {receipt.receiptNumber}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectTx(tx)}
                        className="flex-1 min-w-[110px] min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-medium text-slate-700 glass-subtle rounded-lg"
                      >
                        Details
                      </button>
                      {tx.status === 'paid' && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          className="flex-1 min-w-[110px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-emerald-800 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 rounded-lg"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          Receipt
                        </button>
                      )}
                      {tx.status === 'submitted_for_confirmation' && (
                        <button
                          type="button"
                          onClick={() => onSendToAndroidVerifier(tx)}
                          className="flex-1 min-w-[110px] min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-medium text-amber-800 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-lg"
                        >
                          Verify SMS
                        </button>
                      )}
                      <Link
                        href={getCheckoutPath(tx)}
                        className="flex-1 min-w-[110px] min-h-[44px] inline-flex items-center justify-center gap-1 px-3 text-xs font-medium text-emerald-700 glass-surface rounded-lg"
                      >
                        Checkout
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-300/55 bg-white/45 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Transaction Ref</th>
                    <th className="py-3 px-4">Receipt No.</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Telebirr Ref</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Amount (ETB)</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/55 text-sm">
                  {filtered.map((tx) => {
                    const receipt = receiptByTxRef.get(tx.txRef);
                    return (
                      <tr key={tx.txRef} className="hover:bg-white/50 transition-colors">
                        <td className="py-3 px-6">
                          <button
                            type="button"
                            onClick={() => onSelectTx(tx)}
                            className="font-mono text-xs text-slate-900 hover:text-emerald-700 hover:underline text-left"
                          >
                            {tx.txRef}
                          </button>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {tx.status === 'paid' && receipt ? (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(tx)}
                              className="inline-flex items-center gap-1 font-mono text-xs font-medium text-emerald-800 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 px-2 py-0.5 rounded-md hover:bg-emerald-100 transition-colors"
                            >
                              <Receipt className="w-3 h-3" />
                              {receipt.receiptNumber}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {tx.customerName}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {tx.projectName}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-800">
                          {tx.telebirrRefNumber || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <TransactionStatusText status={tx.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatEtb(tx.amount)}
                        </td>
                        <td className="py-3 px-6 text-right whitespace-nowrap space-x-3">
                          {tx.status === 'paid' && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(tx)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-emerald-700 hover:underline"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              Receipt
                            </button>
                          )}
                          {tx.status === 'submitted_for_confirmation' && (
                            <button
                              type="button"
                              onClick={() => onSendToAndroidVerifier(tx)}
                              className="text-xs font-medium text-amber-700 hover:underline"
                            >
                              Verify SMS
                            </button>
                          )}
                          <Link
                            href={getCheckoutPath(tx)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                          >
                            Checkout
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Transaction Detail Drawer */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex justify-end glass-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelectTx(null);
          }}
        >
          <div className="w-full max-w-md glass-modal border-y-0 border-r-0 h-full px-5 sm:px-6 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain space-y-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-300/55">
              <div>
                <p className="text-xs text-slate-500">Transaction Detail</p>
                <h2
                  id="tx-detail-title"
                  className="text-lg font-semibold text-slate-900 mt-0.5 font-mono tabular-nums"
                >
                  {formatEtb(selectedTx.amount)} ETB
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectTx(null)}
                aria-label="Close transaction detail"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Status</span>
                <TransactionStatusText status={selectedTx.status} />
              </div>
              {selectedReceipt && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Receipt No.</span>
                  <span className="font-mono text-xs font-semibold text-emerald-800 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 px-2 py-0.5 rounded">
                    {selectedReceipt.receiptNumber}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500">txRef</span>
                <code className="text-xs font-mono text-slate-900 break-all text-right">
                  {selectedTx.txRef}
                </code>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Project</span>
                <span className="text-slate-900 font-medium">
                  {selectedTx.projectName}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Pay-To Telebirr</span>
                <span className="font-mono text-slate-900">
                  {selectedTx.telebirrPayToNumber}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Customer</span>
                <span className="text-slate-900">{selectedTx.customerName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Telebirr Ref Number</span>
                <span className="font-mono font-medium text-slate-900">
                  {selectedTx.telebirrRefNumber || 'Not submitted yet'}
                </span>
              </div>
              {typeof selectedTx.parsedSmsAmount === 'number' && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">SMS Parsed Amount</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatEtb(selectedTx.parsedSmsAmount)} ETB
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Webhook Status</span>
                <span className="text-slate-900 capitalize">
                  {selectedTx.webhookStatus}
                </span>
              </div>
            </div>

            {/* Verified Receipt Actions */}
            {selectedTx.status === 'paid' && selectedReceipt ? (
              <div className="p-4 glass-subtle rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-900">
                    Verified Internal Receipt
                  </p>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                    <Lock className="w-3 h-3" />
                    Immutable
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenReceipt(selectedTx);
                      onSelectTx(null);
                    }}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reopen Receipt Animation
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void downloadReceiptPdf(selectedReceipt)}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenReceipt(selectedTx);
                        onSelectTx(null);
                      }}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Receipt
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-amber-900 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-lg p-2.5 leading-relaxed">
                  {RECEIPT_DISCLAIMER}
                </p>
              </div>
            ) : (
              <div className="p-3.5 glass-subtle rounded-xl text-xs text-slate-600">
                Digital receipts are automatically issued only after Android Telebirr SMS payment verification completes.
              </div>
            )}

            <div className="pt-4 border-t border-slate-300/55 space-y-2.5">
              <button
                type="button"
                onClick={() => copyCheckoutUrl(selectedTx)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 glass-btn rounded-lg transition-colors"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copied ? 'Checkout URL Copied' : 'Copy Hosted Checkout URL'}
              </button>

              <Link
                href={getCheckoutPath(selectedTx)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 glass-btn rounded-lg transition-colors"
              >
                Open Hosted Checkout
                <ArrowUpRight className="w-4 h-4" />
              </Link>

              {selectedTx.status === 'submitted_for_confirmation' && (
                <button
                  type="button"
                  onClick={() => {
                    onSendToAndroidVerifier(selectedTx);
                    onSelectTx(null);
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-amber-800 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 hover:bg-amber-100 rounded-lg transition-colors"
                >
                  Simulate Android SMS Match
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
