'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, Copy, KeyRound, Send } from 'lucide-react';
import { copyTextSafely } from '@/lib/clipboard';
import { useGatewayApiBaseUrl } from '@/hooks/useGatewayApiBaseUrl';
import type { MerchantProject } from '@/lib/types';

interface ApiDocsViewProps {
  activeProject: MerchantProject | null;
}

export function ApiDocsView({ activeProject }: ApiDocsViewProps) {
  const [amount, setAmount] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [email, setEmail] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiResponse, setApiResponse] = useState<{
    status: number;
    body: Record<string, unknown>;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const apiBaseUrl = useGatewayApiBaseUrl();

  const copyField = async (id: string, value: string | null | undefined) => {
    const ok = await copyTextSafely(value);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const curlExample = `curl -X POST ${apiBaseUrl}/transaction/initialize \\
  -H "Authorization: Bearer BG-SECK_LIVE-..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": "500.00",
    "currency": "ETB",
    "email": "customer@domain.et",
    "first_name": "Abebe",
    "last_name": "Kebede",
    "project_id": "${activeProject?.id || '<your_project_id>'}",
    "telebirr_number": "${activeProject?.telebirrNumber || '<your_telebirr_number>'}",
    "telebirr_name": "${activeProject?.telebirrAccountName || '<your_telebirr_account_name>'}"
  }'`;

  const runLiveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const [first, ...rest] = customerName.trim().split(/\s+/);
      const res = await fetch('/api/v1/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Number.parseFloat(amount),
          currency: 'ETB',
          email: email.trim(),
          first_name: first || 'Customer',
          last_name: rest.join(' ') || '',
          project_id: activeProject?.id,
          project_name: activeProject?.name,
          telebirr_number: activeProject?.telebirrNumber,
          telebirr_name: activeProject?.telebirrAccountName,
          customization: {
            description: 'API Playground Test Order',
          },
        }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      setApiResponse({ status: res.status, body: json });
    } catch (err) {
      setApiResponse({
        status: 500,
        body: {
          status: 'failed',
          message: err instanceof Error ? err.message : 'Request failed',
        },
      });
    } finally {
      setLoading(false);
    }
  };

  const checkoutUrl =
    apiResponse?.body?.data &&
    typeof (apiResponse.body.data as Record<string, unknown>).checkout_url === 'string'
      ? ((apiResponse.body.data as Record<string, unknown>).checkout_url as string)
      : null;

  const checkoutPath = checkoutUrl
    ? checkoutUrl.replace(/^https?:\/\/[^/]+/, '')
    : null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Chapa-Compatible Telebirr API
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Integrate multiple websites and apps using standard initialize, verify, and webhook endpoints locked to ETB Telebirr.
        </p>
      </div>

      {/* Environment Variables Card */}
      <section
        aria-label="Integration environment variables"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-emerald-700" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Environment Variables for Connected Apps
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Copy these values into your external app&apos;s environment configuration (such as <code className="font-mono">BG_SECRET_KEY</code>, <code className="font-mono">BG_API_BASE</code>, and <code className="font-mono">BG_WEBHOOK_SECRET</code>).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-slate-900">
                BG_API_BASE
              </span>
              <button
                type="button"
                onClick={() => copyField('docs-api-base', apiBaseUrl)}
                className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
              >
                {copiedId === 'docs-api-base' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <code className="block font-mono text-slate-800 break-all">
              {apiBaseUrl}
            </code>
            <p className="text-slate-500">
              Base API URL without <code className="font-mono">/transaction/initialize</code> at the end.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-slate-900">
                BIRR_GATE_INIT_PATH
              </span>
              <button
                type="button"
                onClick={() =>
                  copyField('docs-init-path', '/api/v1/transaction/initialize')
                }
                className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
              >
                {copiedId === 'docs-init-path' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <code className="block font-mono text-slate-800 break-all">
              /api/v1/transaction/initialize
            </code>
            <p className="text-slate-500">
              Checkout initialization endpoint path for client apps and SDKs.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-slate-900">
                BIRR_GATE_VERIFY_PATH
              </span>
              <button
                type="button"
                onClick={() =>
                  copyField('docs-verify-path', '/api/v1/transaction/verify')
                }
                className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
              >
                {copiedId === 'docs-verify-path' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <code className="block font-mono text-slate-800 break-all">
              /api/v1/transaction/verify
            </code>
            <p className="text-slate-500">
              Verification endpoint path (appends <code className="font-mono">/:txRef</code>).
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <span className="block font-mono font-semibold text-slate-900">
              BG_SECRET_KEY
            </span>
            <code className="block font-mono text-slate-800 break-all">
              {activeProject && activeProject.status === 'active'
                ? activeProject.secretKeyPrefix
                : 'BG-SECK_LIVE-... (from Projects & Keys)'}
            </code>
            <p className="text-slate-500">
              Shown in full once when you create, approve, or rotate keys in Projects &amp; Keys.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-slate-900">
                BG_WEBHOOK_SECRET
              </span>
              {activeProject?.status === 'active' && activeProject.webhookSecret && (
                <button
                  type="button"
                  onClick={() =>
                    copyField('docs-wh-secret', activeProject.webhookSecret!)
                  }
                  className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                >
                  {copiedId === 'docs-wh-secret' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              )}
            </div>
            <code className="block font-mono text-slate-800 break-all">
              {activeProject?.status === 'active' && activeProject.webhookSecret
                ? activeProject.webhookSecret
                : 'Available in Projects & Keys or Settings'}
            </code>
            <p className="text-slate-500">
              Verifies <code className="font-mono">Chapa-Signature</code> / <code className="font-mono">x-chapa-signature</code> HMAC-SHA256 webhooks.
            </p>
          </div>
        </div>
      </section>

      {/* Endpoint Summary Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">REST Endpoints</h2>
        </div>
        <div className="divide-y divide-slate-200 text-sm">
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-emerald-700">POST</span>
                <code className="font-mono text-xs text-slate-900">
                  /api/v1/transaction/initialize
                </code>
              </div>
              <p className="text-xs text-slate-600">
                Initializes a Telebirr checkout session and returns a hosted checkout_url.
              </p>
            </div>
            <span className="text-xs text-slate-500">Bearer Secret Key</span>
          </div>

          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-slate-700">GET</span>
                <code className="font-mono text-xs text-slate-900">
                  /api/v1/transaction/verify/:txRef
                </code>
              </div>
              <p className="text-xs text-slate-600">
                Verifies whether the Telebirr SMS confirmation matched the expected ETB amount and reference.
              </p>
            </div>
            <span className="text-xs text-slate-500">Bearer Secret Key</span>
          </div>

          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-emerald-700">POST</span>
                <code className="font-mono text-xs text-slate-900">
                  /api/v1/telebirr/confirm-sms
                </code>
              </div>
              <p className="text-xs text-slate-600">
                Called by the Android app to parse incoming Telebirr SMS and confirm pending orders.
              </p>
            </div>
            <span className="text-xs text-slate-500">Android Pairing Code / Secret Key</span>
          </div>
        </div>
      </section>

      {/* Interactive Live Playground + cURL Example */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <form
          onSubmit={runLiveTest}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live Initialize Playground
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Calls the live Next.js API route and returns a working hosted Telebirr checkout link.
            </p>
          </div>

          <div>
            <label htmlFor="api-secret" className="block text-xs font-medium text-slate-700 mb-1.5">
              Authorization Secret Key
            </label>
            <input
              id="api-secret"
              type="text"
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              placeholder="BG-SECK_TEST-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
              required
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="api-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                Amount (ETB)
              </label>
              <input
                id="api-amount"
                type="number"
                step="0.01"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500.00"
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="api-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Customer Name
              </label>
              <input
                id="api-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Abebe Kebede"
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="api-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Email
            </label>
            <input
              id="api-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="customer@domain.et"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
          >
            <Send className="w-4 h-4" />
            {loading ? 'Sending Request...' : 'Send Initialize Request'}
          </button>

          {apiResponse && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">
                  Response HTTP {apiResponse.status}
                </span>
                {checkoutPath && (
                  <Link
                    href={checkoutPath}
                    className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                  >
                    Open Hosted Checkout
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
              <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto">
                {JSON.stringify(apiResponse.body, null, 2)}
              </pre>
            </div>
          )}
        </form>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  cURL Integration Example
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Drop-in structure matching Chapa initialize calls.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyField('curl', curlExample)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {copiedId === 'curl' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === 'curl' ? 'Copied' : 'Copy cURL'}
              </button>
            </div>

            <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
              {curlExample}
            </pre>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1.5">
            <p className="font-semibold text-slate-900">Telebirr Verification Flow</p>
            <p>
              1. Your backend calls <code className="font-mono">POST /api/v1/transaction/initialize</code> and redirects the customer to <code className="font-mono">checkout_url</code>.
            </p>
            <p>
              2. Customer pays via Telebirr (<code className="font-mono">*127#</code> or Telebirr App) and submits their Telebirr Ref Number.
            </p>
            <p>
              3. The Android confirmation app reads the incoming Telebirr SMS and confirms the exact ETB amount and reference via <code className="font-mono">POST /api/v1/telebirr/confirm-sms</code>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
