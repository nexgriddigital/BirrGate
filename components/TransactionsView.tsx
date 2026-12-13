'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, Copy, Search, X } from 'lucide-react';
import { formatEtb } from '@/lib/api-keys';
import { TransactionStatusText } from './StatusIndicator';
import type {
  MerchantProject,
  TransactionRecord,
  TransactionStatus,
} from '@/lib/types';

interface TransactionsViewProps {
  projects: MerchantProject[];
  transactions: TransactionRecord[];
  selectedTx: TransactionRecord | null;
  onSelectTx: (tx: TransactionRecord | null) => void;
  onOpenNewPayment: () => void;
  onSendToAndroidVerifier: (tx: TransactionRecord) => void;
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
  selectedTx,
  onSelectTx,
  onOpenNewPayment,
  onSendToAndroidVerifier,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (projectFilter !== 'all' && tx.projectId !== projectFilter) return false;
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (!q) return true;
      return (
        tx.txRef.toLowerCase().includes(q) ||
        tx.customerName.toLowerCase().includes(q) ||
        (tx.telebirrRefNumber || '').toLowerCase().includes(q) ||
        tx.projectName.toLowerCase().includes(q)
      );
    });
  }, [transactions, search, projectFilter, statusFilter]);

  const copyCheckoutUrl = (txRef: string) => {
    const url = `${window.location.origin}/pay/${txRef}`;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Telebirr Transactions
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect initialized checkout links, customer Telebirr reference numbers, and SMS match outcomes.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewPayment}
          className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Create Payment Link
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search txRef, Telebirr ref, customer..."
              aria-label="Search transactions"
              className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter by project"
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Transaction Ref</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Telebirr Ref</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Amount (ETB)</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((tx) => (
                  <tr key={tx.txRef} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6">
                      <button
                        type="button"
                        onClick={() => onSelectTx(tx)}
                        className="font-mono text-xs text-slate-900 hover:text-emerald-700 hover:underline text-left"
                      >
                        {tx.txRef}
                      </button>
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
                        href={`/pay/${tx.txRef}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                      >
                        Checkout
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transaction Detail Drawer */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-detail-title"
        >
          <div className="w-full max-w-md bg-white h-full border-l border-slate-200 p-6 overflow-y-auto space-y-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Transaction Receipt</p>
                <h2 id="tx-detail-title" className="text-lg font-semibold text-slate-900 mt-0.5 font-mono tabular-nums">
                  {formatEtb(selectedTx.amount)} ETB
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectTx(null)}
                aria-label="Close transaction detail"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Status</span>
                <TransactionStatusText status={selectedTx.status} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500">txRef</span>
                <code className="text-xs font-mono text-slate-900 break-all text-right">
                  {selectedTx.txRef}
                </code>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Project</span>
                <span className="text-slate-900 font-medium">{selectedTx.projectName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Pay-To Telebirr</span>
                <span className="font-mono text-slate-900">{selectedTx.telebirrPayToNumber}</span>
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
                <span className="text-slate-900 capitalize">{selectedTx.webhookStatus}</span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <button
                type="button"
                onClick={() => copyCheckoutUrl(selectedTx.txRef)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Checkout URL Copied' : 'Copy Hosted Checkout URL'}
              </button>

              <Link
                href={`/pay/${selectedTx.txRef}`}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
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
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors"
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
