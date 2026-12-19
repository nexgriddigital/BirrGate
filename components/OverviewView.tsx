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
import { copyTextSafely } from '@/lib/clipboard';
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

  const copyText = async (id: string, value: string | null | undefined) => {
    const ok = await copyTextSafely(value);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const paidTransactions = transactions.filter((t) => t.status === 'paid');
  const settledEtb = paidTransactions.reduce((sum, t) => sum + t.amount, 0);
  const pendingSmsCount = transactions.filter(
    (t) => t.status === 'submitted_for_confirmation'
  ).length;
  const activeProjectsCount = projects.filter((p) => p.status === 'active').length;
  const pendingApprovalCount = projects.filter(
    (p) => p.status === 'pending_approval'
  ).length;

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
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/mobile"
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs sm:text-sm font-medium text-emerald-800 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-4 h-4" />
            Mobile App
          </Link>
          {projects.length > 0 && (
            <button
              type="button"
              onClick={onOpenNewProject}
              className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <section aria-label="Gateway summary metrics">
        <div className="grid grid-cols-2 lg:grid-cols-4 glass-surface rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-r lg:border-b-0 border-slate-300/55 min-w-0">
            <p className="text-xs font-medium text-slate-500">Settled Volume</p>
            <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums break-words">
              {formatEtb(settledEtb)} <span className="text-xs sm:text-sm font-normal text-slate-500">ETB</span>
            </p>
            <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
              Telebirr confirmed settlements
            </p>
          </div>
          <div className="p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-slate-300/55 min-w-0">
            <p className="text-xs font-medium text-slate-500">Confirmed Payments</p>
            <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {paidTransactions.length}
            </p>
            <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
              Out of {transactions.length} initialized links
            </p>
          </div>
          <div className="p-4 sm:p-5 border-r border-slate-300/55 min-w-0">
            <p className="text-xs font-medium text-slate-500">Awaiting SMS Check</p>
            <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-semibold text-amber-700 font-mono tabular-nums">
              {pendingSmsCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab('android')}
              className="mt-1 text-[11px] sm:text-xs font-medium text-emerald-700 hover:underline text-left"
            >
              Open Android Verifier
            </button>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <p className="text-xs font-medium text-slate-500">Active Projects</p>
            <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {activeProjectsCount}
            </p>
            {pendingApprovalCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigateTab('projects')}
                className="mt-1 text-[11px] sm:text-xs font-medium text-amber-700 hover:underline text-left"
              >
                {pendingApprovalCount} pending approval · Review Pending
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigateTab('projects')}
                className="mt-1 text-[11px] sm:text-xs font-medium text-emerald-700 hover:underline text-left"
              >
                Manage API Keys
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Active Project Credentials Strip */}
      {activeProject ? (
        <section
          aria-label="Active project credentials"
          className="glass-surface rounded-xl p-4 sm:p-6"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-300/55">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">
                Active Project ·{' '}
                {activeProject.environment === 'live' ? 'Live Production' : 'Test Sandbox'} ·{' '}
                {activeProject.status === 'active'
                  ? 'Active'
                  : activeProject.status === 'pending_approval'
                    ? 'Pending Master Approval'
                    : activeProject.status === 'rejected'
                      ? 'Rejected'
                      : 'Paused'}
              </p>
              <h2 className="text-lg font-semibold text-slate-900 mt-0.5 break-words">
                {activeProject.name}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('projects')}
                className="min-h-[42px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {activeProject.status === 'pending_approval'
                  ? 'Review Approval'
                  : 'Rotate Keys'}
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('android')}
                className="min-h-[42px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Android Pairing
              </button>
            </div>
          </div>

          {activeProject.status !== 'active' && (
            <div className="mt-4 p-3 text-xs text-amber-900 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-lg">
              {activeProject.status === 'pending_approval'
                ? 'This project is awaiting Master User (Amanueal_G) approval. Keys and payment links unlock after approval.'
                : activeProject.status === 'rejected'
                  ? 'This project was rejected by the Master Administrator.'
                  : 'This project is paused. Activate it in Projects & Keys before accepting new payments.'}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5">
            <div>
              <p className="text-xs text-slate-500 mb-1">Public Key</p>
              {activeProject.status === 'pending_approval' ||
              activeProject.status === 'rejected' ? (
                <code className="text-xs font-mono text-amber-800">
                  {activeProject.status === 'rejected'
                    ? 'Locked (Rejected)'
                    : 'Pending Master approval'}
                </code>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <code className="text-xs font-mono text-slate-800 truncate">
                    {activeProject.publicKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('pub', activeProject.publicKey)}
                    aria-label="Copy public key"
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-white/60 shrink-0"
                  >
                    {copiedId === 'pub' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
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
              {activeProject.status === 'pending_approval' ||
              activeProject.status === 'rejected' ? (
                <code className="text-xs font-mono text-amber-800">
                  {activeProject.status === 'rejected'
                    ? 'Locked (Rejected)'
                    : 'Pending Master approval'}
                </code>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <code className="text-xs font-mono text-slate-800 truncate">
                    {activeProject.androidPairingCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('andr', activeProject.androidPairingCode)}
                    aria-label="Copy Android pairing code"
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-white/60 shrink-0"
                  >
                    {copiedId === 'andr' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="glass-surface rounded-xl p-8 text-center space-y-3">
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
      <section className="glass-surface rounded-xl overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-slate-300/55">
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
            className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap self-start sm:self-auto"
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
                className="px-4 py-2 text-sm font-medium text-slate-700 glass-btn rounded-lg transition-colors"
              >
                Create Payment Link
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Touch Card List */}
            <div className="md:hidden divide-y divide-slate-300/55">
              {recent.map((tx) => {
                const checkoutHref = tx.checkoutToken
                  ? `/pay/${tx.txRef}?session=${encodeURIComponent(tx.checkoutToken)}`
                  : `/pay/${tx.txRef}`;
                return (
                  <div key={tx.txRef} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectTransaction(tx)}
                          className="text-sm font-semibold text-slate-900 hover:text-emerald-700 text-left truncate block max-w-full"
                        >
                          {tx.customerName}
                        </button>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {tx.projectName}
                        </p>
                      </div>
                      <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 whitespace-nowrap shrink-0">
                        {formatEtb(tx.amount)} ETB
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <TransactionStatusText status={tx.status} />
                      <span className="font-mono text-slate-500 truncate">
                        {tx.telebirrRefNumber || tx.txRef}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {tx.status === 'paid' && onOpenReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-emerald-800 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 rounded-lg"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          Receipt
                        </button>
                      )}
                      <Link
                        href={checkoutHref}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-slate-700 glass-surface rounded-lg"
                      >
                        Open Checkout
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
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Telebirr Ref</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Amount (ETB)</th>
                    <th className="py-3 px-6 text-right">Checkout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/55 text-sm">
                  {recent.map((tx) => (
                    <tr key={tx.txRef} className="hover:bg-white/50 transition-colors">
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
          </>
        )}
      </section>
    </div>
  );
}
