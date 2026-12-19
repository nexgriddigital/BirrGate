'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, ExternalLink, Receipt, Smartphone } from 'lucide-react';
import { copyTextSafely } from '@/lib/clipboard';
import { parseTelebirrSms } from '@/lib/telebirr-parser';
import { formatEtb } from '@/lib/api-keys';
import { useGatewayOrigin } from '@/hooks/useGatewayApiBaseUrl';
import { SmsMatchStatusText } from './StatusIndicator';
import type {
  MerchantProject,
  ReceiptRecord,
  SmsConfirmationRecord,
  TransactionRecord,
  WebhookLogRecord,
} from '@/lib/types';

interface AndroidVerifierViewProps {
  projects: MerchantProject[];
  activeProject: MerchantProject | null;
  transactions: TransactionRecord[];
  smsConfirmations: SmsConfirmationRecord[];
  webhookLogs: WebhookLogRecord[];
  prefillTx: TransactionRecord | null;
  onConfirmSms: (input: {
    project: MerchantProject;
    smsText: string;
    deviceId: string;
  }) => Promise<{
    matchReason: string;
    matchStatus: string;
    receipt?: ReceiptRecord;
  }>;
  onViewReceipt?: (receipt: ReceiptRecord) => void;
}

export function AndroidVerifierView({
  projects,
  activeProject,
  transactions,
  smsConfirmations,
  webhookLogs,
  prefillTx,
  onConfirmSms,
  onViewReceipt,
}: AndroidVerifierViewProps) {
  const defaultPending = useMemo(
    () =>
      prefillTx ||
      transactions.find((t) => t.status === 'submitted_for_confirmation') ||
      transactions.find((t) => t.status === 'awaiting_payment') ||
      null,
    [prefillTx, transactions]
  );

  const [selectedProjectId, setSelectedProjectId] = useState(
    defaultPending?.projectId ||
      activeProject?.id ||
      projects.find((p) => p.status === 'active')?.id ||
      projects[0]?.id ||
      ''
  );
  const [deviceId, setDeviceId] = useState('android-telebirr-pos-01');
  const [smsText, setSmsText] = useState(() => {
    if (defaultPending) {
      const ref = defaultPending.telebirrRefNumber || '';
      return ref
        ? `Dear Customer, You have received ETB ${defaultPending.amount.toFixed(2)} from ${defaultPending.customerName} on 12/12/2026 15:10:00. Your transaction number is ${ref}.`
        : '';
    }
    return '';
  });
  const [submitting, setSubmitting] = useState(false);
  const [resultBanner, setResultBanner] = useState<{
    status: string;
    message: string;
    receipt?: ReceiptRecord;
  } | null>(null);
  const [copiedKotlin, setCopiedKotlin] = useState(false);

  const targetProject =
    projects.find((p) => p.id === selectedProjectId) ||
    activeProject ||
    projects.find((p) => p.status === 'active') ||
    projects[0] ||
    null;

  const liveParsed = useMemo(() => parseTelebirrSms(smsText), [smsText]);

  const pendingOrders = useMemo(
    () =>
      transactions.filter(
        (t) =>
          t.status === 'submitted_for_confirmation' ||
          (t.status === 'awaiting_payment' && Boolean(t.telebirrRefNumber))
      ),
    [transactions]
  );

  const handleFastVerify = async (tx: TransactionRecord) => {
    const project =
      projects.find((p) => p.id === tx.projectId) || targetProject;
    if (!project) return;
    const ref = tx.telebirrRefNumber || 'DLG6NG1A6K';
    const generatedSms = `Dear Customer, You have received ETB ${tx.amount.toFixed(2)} from ${tx.customerName || 'Customer'} on 12/12/2026 15:10:00. Your transaction number is ${ref}.`;

    setSelectedProjectId(project.id);
    setSmsText(generatedSms);
    setSubmitting(true);
    setResultBanner(null);
    try {
      const res = await onConfirmSms({
        project,
        smsText: generatedSms,
        deviceId: deviceId.trim() || 'android-telebirr-pos-01',
      });
      setResultBanner({
        status: res.matchStatus,
        message: res.matchReason,
        receipt: res.receipt,
      });
    } catch (err) {
      setResultBanner({
        status: 'error',
        message: err instanceof Error ? err.message : 'Fast verification failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const loadSample = (mode: 'match' | 'mismatch' | 'unknown') => {
    const pending =
      transactions.find(
        (t) =>
          t.projectId === targetProject?.id &&
          t.status === 'submitted_for_confirmation'
      ) ||
      transactions.find((t) => t.status === 'submitted_for_confirmation') ||
      transactions[0];

    if (mode === 'match' && pending) {
      if (pending.projectId !== selectedProjectId) {
        setSelectedProjectId(pending.projectId);
      }
      const ref = pending.telebirrRefNumber || 'BJU89K2L1M';
      setSmsText(
        `Dear Customer, You have received ETB ${pending.amount.toFixed(2)} from ${pending.customerName} (251922334455) on 12/12/2026 15:12:00. Your transaction number is ${ref}. Your current balance is ETB 24,500.00.`
      );
      return;
    }

    if (mode === 'mismatch' && pending) {
      if (pending.projectId !== selectedProjectId) {
        setSelectedProjectId(pending.projectId);
      }
      const wrongAmount = Math.max(10, pending.amount - 150);
      const ref = pending.telebirrRefNumber || 'BJU89K2L1M';
      setSmsText(
        `Dear Customer, You have received ETB ${wrongAmount.toFixed(2)} from ${pending.customerName} (251922334455) on 12/12/2026 15:14:00. Your transaction number is ${ref}. Your current balance is ETB 24,350.00.`
      );
      return;
    }

    setSmsText(
      'Dear Customer, You have received ETB 650.00 from Kebede Worku (251944556677) on 12/12/2026 15:18:00. Your transaction number is UNK9991112. Your current balance is ETB 12,100.00.'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetProject) return;
    setSubmitting(true);
    setResultBanner(null);
    try {
      const res = await onConfirmSms({
        project: targetProject,
        smsText,
        deviceId: deviceId.trim() || 'android-telebirr-pos-01',
      });
      setResultBanner({
        status: res.matchStatus,
        message: res.matchReason,
        receipt: res.receipt,
      });
    } catch (err) {
      setResultBanner({
        status: 'error',
        message: err instanceof Error ? err.message : 'Verification failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const gatewayOrigin = useGatewayOrigin();

  const sampleDeviceId =
    targetProject?.allowedDeviceIds?.[0] || 'bg-dev-replace-with-unique-id';

  const kotlinSnippet = `// 1) Push incoming Telebirr SMS -> BirrGate POST /api/v1/telebirr/confirm-sms
//    Auth (use ONE):
//    - X-Android-Pairing-Code: <project pairing code>
//    - X-Android-Device-ID: <unique 8-80 char allowlisted ID; do NOT use Build.MODEL>
//    - Authorization: Bearer BG-SECK_...
val uniqueDeviceId = "${sampleDeviceId}"
val payload = JSONObject().apply {
    put("sms_text", incomingTelebirrSmsBody)
    put("sender_address", "telebirr")
    put("device_id", uniqueDeviceId)
}
val request = Request.Builder()
    .url("${gatewayOrigin}/api/v1/telebirr/confirm-sms")
    .addHeader("X-Android-Pairing-Code", "${targetProject?.androidPairingCode || 'BG-ANDR-XXXX'}")
    // Or omit the pairing code above and authenticate with an allowlisted device ID:
    // .addHeader("X-Android-Device-ID", uniqueDeviceId)
    .addHeader("Content-Type", "application/json")
    .post(payload.toString().toRequestBody("application/json".toMediaType()))
    .build()

// Expected JSON response statuses:
// "confirmed" | "amount_mismatch" | "duplicate" | "ref_not_found" | "parse_error"
// When confirmed & autoIssueReceiptOnSmsMatch=true:
// response.optJSONObject("receipt") -> { receipt_number, disclaimer }

// 2) Dashboard / Mobile Companion Queue Sync:
// GET /api/v1/telebirr/confirm-sms (Header: X-Android-Pairing-Code or X-Android-Device-ID)`;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Android Telebirr SMS Verifier
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Test and monitor how the companion Android app reads incoming Telebirr SMS receipts, enforces strict ETB amount checks, and issues immutable receipts.
          </p>
        </div>
        <Link
          href="/mobile"
          className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-emerald-800 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Open Mobile Companion App</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </Link>
      </div>

      {/* Live Pending Submissions Banner */}
      {pendingOrders.length > 0 && (
        <section className="bg-amber-50/70 border border-amber-200/90 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
              </span>
              <h2 className="text-sm font-semibold text-slate-900">
                Pending Customer Submissions Awaiting SMS ({pendingOrders.length})
              </h2>
            </div>
            <span className="text-xs text-slate-500">
              Checkout links awaiting verification
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingOrders.map((p) => (
              <div
                key={p.txRef}
                className="glass-surface border-amber-300/80 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-900">
                      {p.projectName}
                    </span>
                    <p className="text-xs text-slate-500">
                      Customer: <span className="font-medium text-slate-700">{p.customerName}</span>
                    </p>
                  </div>
                  <span className="text-sm font-bold font-mono text-emerald-800">
                    {formatEtb(p.amount)} ETB
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs glass-subtle p-2 rounded">
                  <span className="text-slate-500">Customer Telebirr Ref:</span>
                  <code className="font-mono font-bold text-slate-900">
                    {p.telebirrRefNumber || 'Awaiting entry'}
                  </code>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[11px] text-slate-400 truncate max-w-full">
                    {p.txRef}
                  </span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleFastVerify(p)}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-md transition-colors shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Verify &amp; Confirm SMS
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Interactive Simulator + Live Parser */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 glass-surface rounded-xl p-4 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Simulate Incoming Android SMS
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={transactions.length === 0}
                onClick={() => loadSample('match')}
                className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 text-xs font-medium text-slate-700 glass-btn disabled:opacity-50 rounded-md transition-colors"
              >
                Fill From Pending Order
              </button>
              <button
                type="button"
                disabled={transactions.length === 0}
                onClick={() => loadSample('mismatch')}
                className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 text-xs font-medium text-slate-700 glass-btn disabled:opacity-50 rounded-md transition-colors"
              >
                Test Amount Mismatch
              </button>
              <button
                type="button"
                onClick={() => loadSample('unknown')}
                className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 text-xs font-medium text-slate-700 glass-btn rounded-md transition-colors"
              >
                Test Unknown Ref
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sms-project" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Project
              </label>
              <select
                id="sms-project"
                value={targetProject?.id || ''}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                disabled={projects.length === 0}
                className="w-full px-3 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-white/45 disabled:text-slate-500"
              >
                {projects.length === 0 ? (
                  <option value="">No projects created yet</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.telebirrNumber}
                      {p.status === 'pending_approval'
                        ? ' · Pending Approval'
                        : p.status === 'rejected'
                          ? ' · Rejected'
                          : p.status === 'paused'
                            ? ' · Paused'
                            : ''}
                      )
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label htmlFor="sms-device" className="block text-xs font-medium text-slate-700 mb-1.5">
                Android Device ID
              </label>
              <input
                id="sms-device"
                type="text"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sms-body" className="block text-xs font-medium text-slate-700 mb-1.5">
              Telebirr SMS Text
            </label>
            <textarea
              id="sms-body"
              rows={4}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="Paste incoming Telebirr SMS receipt here (e.g. You have received ETB 500.00... Your transaction number is ...)"
              required
              className="w-full px-3 py-2.5 text-sm font-mono glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {resultBanner && (
            <div
              role="status"
              className={`p-3.5 rounded-lg border text-xs font-medium flex flex-wrap items-center justify-between gap-3 ${
                resultBanner.status === 'matched'
                  ? 'bg-emerald-50/75 backdrop-blur-md border-emerald-200/80 text-emerald-900'
                  : resultBanner.status === 'amount_mismatch' || resultBanner.status === 'error'
                    ? 'bg-rose-50/75 backdrop-blur-md border-rose-200/80 text-rose-900'
                    : 'bg-amber-50/75 backdrop-blur-md border-amber-200/80 text-amber-900'
              }`}
            >
              <span>{resultBanner.message}</span>
              {resultBanner.receipt && onViewReceipt && (
                <button
                  type="button"
                  onClick={() => onViewReceipt(resultBanner.receipt!)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md shrink-0"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  View Receipt ({resultBanner.receipt.receiptNumber})
                </button>
              )}
            </div>
          )}

          {targetProject && targetProject.status !== 'active' && (
            <div className="p-3 text-xs font-medium text-amber-900 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-lg">
              {targetProject.status === 'pending_approval'
                ? 'Target project is awaiting Master User (Amanueal_G) approval before SMS confirmations are accepted.'
                : targetProject.status === 'rejected'
                  ? 'Target project was rejected by the Master Administrator.'
                  : 'Target project is paused. Activate it in Projects & Keys before confirming SMS.'}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs text-slate-500">
              Pairing code:{' '}
              <code className="font-mono text-slate-700">
                {targetProject?.status === 'pending_approval'
                  ? 'Pending Master approval'
                  : targetProject?.status === 'rejected'
                    ? 'Locked (Rejected)'
                    : targetProject?.androidPairingCode || '—'}
              </code>
              {targetProject?.allowedDeviceIds &&
                targetProject.allowedDeviceIds.length > 0 && (
                  <>
                    {' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span className="text-slate-600">
                      {targetProject.allowedDeviceIds.length} authorized device
                      {targetProject.allowedDeviceIds.length === 1 ? '' : 's'}
                    </span>
                  </>
                )}
            </span>
            <button
              type="submit"
              disabled={
                submitting || !targetProject || targetProject.status !== 'active'
              }
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting ? 'Verifying...' : 'Verify & Confirm SMS'}
            </button>
          </div>
        </form>

        {/* Live Extracted Fields Preview */}
        <div className="lg:col-span-5 glass-surface rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live SMS Extraction Preview
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time parser output shared by BirrGate API and the Android app.
            </p>

            <dl className="mt-5 space-y-3.5 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <dt className="text-slate-500">Valid Incoming Telebirr</dt>
                <dd className={`font-medium ${liveParsed.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {liveParsed.ok ? `Yes (${liveParsed.confidence} confidence)` : 'No'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <dt className="text-slate-500">Extracted Amount</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900">
                  {liveParsed.amount !== null ? `${formatEtb(liveParsed.amount)} ETB` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <dt className="text-slate-500">Reference Number</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {liveParsed.referenceNumber || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-100">
                <dt className="text-slate-500 shrink-0">Sender Name</dt>
                <dd className="text-slate-900 text-right truncate">{liveParsed.senderName || '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <dt className="text-slate-500 shrink-0">Sender Phone</dt>
                <dd className="font-mono text-slate-900 text-right">{liveParsed.senderPhone || '—'}</dd>
              </div>
            </dl>
          </div>

          {!liveParsed.ok && liveParsed.reason && (
            <p className="text-xs text-rose-700 bg-rose-50/75 backdrop-blur-md border border-rose-200/80 rounded-lg p-3">
              {liveParsed.reason}
            </p>
          )}
        </div>
      </div>

      {/* Android Kotlin Integration Contract */}
      <section className="glass-surface rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Android Confirmation App Integration Contract
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Endpoint your companion Android SMS listener calls when a Telebirr SMS arrives, including strict ETB matching and automatic receipt issuance.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyTextSafely(kotlinSnippet);
              if (ok) {
                setCopiedKotlin(true);
                setTimeout(() => setCopiedKotlin(false), 1800);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
          >
            {copiedKotlin ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKotlin ? 'Copied' : 'Copy Kotlin Snippet'}
          </button>
        </div>
        <pre className="p-4 glass-dark-strong text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
          {kotlinSnippet}
        </pre>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-600 pt-1">
          <div className="p-3 glass-subtle rounded-lg">
            <p className="font-semibold text-slate-900">Pairing &amp; Queue Sync</p>
            <p className="mt-1">
              Both <code className="font-mono text-slate-800">/</code> and <code className="font-mono text-slate-800">/mobile</code> poll <code className="font-mono text-slate-800">GET /api/v1/telebirr/confirm-sms</code> using your project&apos;s pairing code or an authorized Android Device ID.
            </p>
          </div>
          <div className="p-3 glass-subtle rounded-lg">
            <p className="font-semibold text-slate-900">Strict ETB Policy</p>
            <p className="mt-1">
              Partial or mismatched transfers return <code className="font-mono text-slate-800">amount_mismatch</code> and withhold receipt issuance when strict matching is enabled in Settings.
            </p>
          </div>
          <div className="p-3 glass-subtle rounded-lg">
            <p className="font-semibold text-slate-900">Auto-Issued Receipts</p>
            <p className="mt-1">
              Confirmed matches return <code className="font-mono text-slate-800">receipt.receipt_number</code> and the non-editable disclaimer for customer proof.
            </p>
          </div>
        </div>
      </section>

      {/* SMS Confirmation History + Webhook Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-surface rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-300/55">
            <h2 className="text-base font-semibold text-slate-900">
              SMS Verification Log
            </h2>
          </div>
          {smsConfirmations.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No SMS confirmations logged yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-300/55">
              {smsConfirmations.slice(0, 6).map((item) => (
                <div key={item.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-slate-900">
                      {item.parsedRefNumber || 'No Ref'} ·{' '}
                      {typeof item.parsedAmount === 'number'
                        ? `${formatEtb(item.parsedAmount)} ETB`
                        : '—'}
                    </span>
                    <SmsMatchStatusText status={item.matchStatus} />
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2 font-mono">
                    {item.rawSmsText}
                  </p>
                  <p className="text-xs text-slate-400">
                    Device: {item.deviceId || 'unknown'}
                    {item.txRef ? ` · Order ${item.txRef}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="glass-surface rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-300/55">
            <h2 className="text-base font-semibold text-slate-900">
              Outbound Webhook Deliveries
            </h2>
          </div>
          {webhookLogs.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No webhook events dispatched yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-300/55">
              {webhookLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {log.event}
                    </span>
                    <span
                      className={`text-xs font-mono ${
                        log.httpStatus >= 200 && log.httpStatus < 300
                          ? 'text-emerald-700'
                          : log.httpStatus === 0
                            ? 'text-amber-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {log.httpStatus === 0
                        ? 'Pending / Failed'
                        : `HTTP ${log.httpStatus}`}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-600 truncate">
                    {log.targetUrl}
                  </p>
                  <p className="text-xs font-mono text-slate-500 truncate">
                    {log.payloadSummary}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
