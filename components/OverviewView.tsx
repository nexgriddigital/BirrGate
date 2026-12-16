'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  Plus,
  Receipt,
  Smartphone,
} from 'lucide-react';
import { formatEtb } from '@/lib/api-keys';
import { TransactionStatusText } from './StatusIndicator';
import type {
  MerchantProject,
  ReceiptRecord,
  TransactionRecord,
} from '@/lib/types';

interface OverviewViewProps {
  projects: MerchantProject[];
  activeProject: MerchantProject | null;
  transactions: TransactionRecord[];
  receipts?: ReceiptRecord[];
  onOpenNewPayment: () => void;
  onOpenNewProject: () => void;
  onNavigateTab: (
    tab: 'overview' | 'projects' | 'transactions' | 'android' | 'docs' | 'settings'
  ) => void;
  onSelectTransaction: (tx: TransactionRecord) => void;
  onOpenReceipt?: (tx: TransactionRecord) => void;
}

export function OverviewView({
  projects,
  activeProject,
  transactions,
  receipts = [],
  onOpenNewPayment,
  onOpenNewProject,
  onNavigateTab,
  onSelectTransaction,
  onOpenReceipt,
}: OverviewViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = (id: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const paidTransactions = transactions.filter((t) => t.status === 'paid');
  const settledEtb = paidTransactions.reduce((sum, t) => sum + t.amount, 0);
  const pendingSmsCount = transactions.filter(
    (t) => t.status === 'submitted_for_confirmation'
  ).length;
  const activeProjectsCount = projects.filter((p) => p.status === 'active').length;

  const recent = transactions.slice(0, 8);

  return (
    <div className="space-y-8">
      {/* Page Intro */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
            Telebirr Gateway Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor ETB settlement across integrated projects and verify customer Telebirr transfers.
          </p>
        </div>
        {projects.length > 0 && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenNewProject}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          </div>
        )}
      </div>

      {/* 4-Column KPI Strip */}
      <section aria-label="Gateway summary metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Settled Volume</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatEtb(settledEtb)} <span className="text-sm font-normal text-slate-500">ETB</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Telebirr confirmed settlements
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Confirmed Payments</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {paidTransactions.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Out of {transactions.length} initialized links
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Awaiting SMS Check</p>
            <p className="mt-2 text-2xl font-semibold text-amber-700 font-mono tabular-nums">
              {pendingSmsCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab('android')}
              className="mt-1 text-xs font-medium text-emerald-700 hover:underline"
            >
              Open Android Verifier
            </button>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Active Projects</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {activeProjectsCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab('projects')}
              className="mt-1 text-xs font-medium text-emerald-700 hover:underline"
            >
              Manage API Keys
            </button>
          </div>
        </div>
      </section>

      {/* Active Project Credentials Strip */}
      {activeProject ? (
        <section
          aria-label="Active project credentials"
          className="bg-white border border-slate-200 rounded-xl p-6"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Active Project · {activeProject.environment === 'live' ? 'Live Production' : 'Test Sandbox'} · Telebirr Only
              </p>
              <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                {activeProject.name}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('projects')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Rotate Keys
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('android')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Android Pairing
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5">
            <div>
              <p className="text-xs text-slate-500 mb-1">Public Key</p>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs font-mono text-slate-800 truncate">
                  {activeProject.publicKey}
                </code>
                <button
                  type="button"
                  onClick={() => copyText('pub', activeProject.publicKey)}
                  aria-label="Copy public key"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 shrink-0"
                >
                  {copiedId === 'pub' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-500 mb-1">Telebirr Receiver</p>
              <p className="text-sm font-medium text-slate-900 font-mono tabular-nums">
                {activeProject.telebirrNumber}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {activeProject.telebirrAccountName}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500 mb-1">Android Pairing Code</p>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs font-mono text-slate-800 truncate">
                  {activeProject.androidPairingCode}
                </code>
                <button
                  type="button"
                  onClick={() => copyText('andr', activeProject.androidPairingCode)}
                  aria-label="Copy Android pairing code"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 shrink-0"
                >
                  {copiedId === 'andr' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            No Telebirr projects configured yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Create your first merchant project to generate BirrGate API keys and pair your Android Telebirr confirmation app.
          </p>
          <button
            type="button"
            onClick={onOpenNewProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create First Project
          </button>
        </section>
      )}

      {/* Recent Transactions Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Recent Telebirr Payments
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customer reference submissions and Android SMS confirmations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('transactions')}
            className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
          >
            View all transactions
          </button>
        </div>

        {recent.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              {projects.length === 0
                ? 'Create a project above to start initializing Telebirr payment links.'
                : 'No transactions initialized yet. Create a payment link to test the Telebirr checkout flow.'}
            </p>
            {projects.length > 0 && (
              <button
                type="button"
                onClick={onOpenNewPayment}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Create Payment Link
              </button>
            )}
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
                  <th className="py-3 px-6 text-right">Checkout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {recent.map((tx) => (
                  <tr key={tx.txRef} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6">
                      <button
                        type="button"
                        onClick={() => onSelectTransaction(tx)}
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
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {tx.telebirrRefNumber || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <TransactionStatusText status={tx.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatEtb(tx.amount)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap space-x-3">
                      {tx.status === 'paid' && onOpenReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          title={
                            receipts.find((r) => r.txRef === tx.txRef)?.receiptNumber ||
                            'View Receipt'
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-emerald-700 hover:underline"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          Receipt
                        </button>
                      )}
                      <Link
                        href={
                          tx.checkoutToken
                            ? `/pay/${tx.txRef}?session=${encodeURIComponent(tx.checkoutToken)}`
                            : `/pay/${tx.txRef}`
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                      >
                        Open
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
