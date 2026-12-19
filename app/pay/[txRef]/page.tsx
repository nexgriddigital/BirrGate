'use client';

import React, { Suspense, use, useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Hourglass,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import {
  getPublicCheckoutSession,
  submitCustomerTelebirrRef,
} from '@/lib/gateway-store';
import { copyTextSafely } from '@/lib/clipboard';
import { formatEtb } from '@/lib/api-keys';
import { normalizeTelebirrRef } from '@/lib/telebirr-parser';
import type { CheckoutSessionRecord } from '@/lib/types';
import type { SandboxState } from '@/lib/seed-data';
import {
  BrandLoadingScreen,
  BRAND_LOADING_MIN_MS,
} from '@/components/BrandLoadingScreen';
import { EthiopiaBackdrop } from '@/components/EthiopiaBackdrop';
import { LegalFooter } from '@/components/LegalFooter';

const SANDBOX_STORAGE_KEY = 'birrgate_sandbox_v2';

function isSafeHttpUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export default function HostedTelebirrCheckoutPage({
  params,
}: {
  params: Promise<{ txRef: string }>;
}) {
  const { txRef } = use(params);
  return (
    <Suspense
      fallback={
        <div className="relative isolate min-h-screen bg-transparent flex items-center justify-center p-6">
          <EthiopiaBackdrop variant="console" />
          <div className="w-full max-w-md">
            <BrandLoadingScreen compact />
          </div>
        </div>
      }
    >
      <CheckoutContent txRef={txRef} />
    </Suspense>
  );
}

function CheckoutContent({ txRef }: { txRef: string }) {
  const searchParams = useSearchParams();
  const sessionToken = searchParams?.get('session');

  const [session, setSession] = useState<CheckoutSessionRecord | null>(null);
  const [source, setSource] = useState<'api' | 'firestore' | 'sandbox' | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [minSplashDone, setMinSplashDone] = useState(false);
  const [telebirrRefInput, setTelebirrRefInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [editingRef, setEditingRef] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMinSplashDone(true);
    }, BRAND_LOADING_MIN_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const fetchSessionData = useCallback(async () => {
    // 1. Check API memory / HMAC-signed session
    const apiUrl = sessionToken
      ? `/api/v1/checkout/${encodeURIComponent(txRef)}?session=${encodeURIComponent(sessionToken)}`
      : `/api/v1/checkout/${encodeURIComponent(txRef)}`;
    const apiRes = await fetch(apiUrl);
    if (apiRes.ok) {
      const data = (await apiRes.json()) as { session?: CheckoutSessionRecord | null };
      if (data.session) {
        return { session: data.session, source: 'api' as const };
      }
    }

    // 2. Check Firestore public checkoutSessions
    try {
      const fsSession = await getPublicCheckoutSession(txRef);
      if (fsSession) {
        return { session: fsSession, source: 'firestore' as const };
      }
    } catch {
      // Fallback to local sandbox if Firestore doc not found or offline
    }

    // 3. Check local sandbox state
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SandboxState;
          const tx = parsed.transactions?.find((t) => t.txRef === txRef);
          if (tx) {
            return {
              session: {
                txRef: tx.txRef,
                ownerId: tx.ownerId,
                projectId: tx.projectId,
                projectName: tx.projectName,
                environment: tx.environment,
                amount: tx.amount,
                currency: 'ETB' as const,
                merchantTelebirrNumber: tx.telebirrPayToNumber,
                merchantTelebirrName: tx.telebirrPayToName,
                description: tx.description,
                telebirrRefNumber: tx.telebirrRefNumber,
                status: tx.status,
                returnUrl: tx.returnUrl,
                createdAt: tx.createdAt,
                updatedAt: tx.updatedAt,
                submittedAt: tx.submittedAt,
                confirmedAt: tx.confirmedAt,
              },
              source: 'sandbox' as const,
            };
          }
        }
      } catch {
        // Ignore corrupt localStorage sandbox data
      }
    }

    return { session: null, source: null };
  }, [txRef, sessionToken]);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchSessionData();
      setSession(result.session);
      setSource(result.source);
    } finally {
      setLoading(false);
    }
  }, [fetchSessionData]);

  useEffect(() => {
    let cancelled = false;
    void fetchSessionData()
      .then((result) => {
        if (cancelled) return;
        setSession(result.session);
        setSource(result.source);
        setError(null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchSessionData]);

  const sessionStatus = session?.status;

  // Live auto-polling: Polls every 2.5s when awaiting payment or SMS verification
  useEffect(() => {
    if (
      sessionStatus !== 'submitted_for_confirmation' &&
      sessionStatus !== 'awaiting_payment'
    ) {
      return;
    }

    let active = true;
    const interval = window.setInterval(async () => {
      try {
        setIsPolling(true);
        const result = await fetchSessionData();
        if (!active) return;
        if (result.session) {
          const isTerminal =
            result.session.status === 'paid' ||
            result.session.status === 'failed' ||
            result.session.status === 'expired';
          if (editingRef && !isTerminal) {
            return;
          }
          if (isTerminal && editingRef) {
            setEditingRef(false);
          }
          setSession((prev) => {
            if (!prev) return result.session;
            if (
              prev.status !== result.session?.status ||
              prev.telebirrRefNumber !== result.session?.telebirrRefNumber ||
              prev.confirmedAt !== result.session?.confirmedAt
            ) {
              return result.session;
            }
            return prev;
          });
          if (result.source && result.source !== source) {
            setSource(result.source);
          }
        }
      } catch {
        // ignore polling errors
      } finally {
        if (active) {
          setIsPolling(false);
        }
      }
    }, 2500);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [sessionStatus, fetchSessionData, source, editingRef]);

  const handleSubmitRef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setError(null);

    const normalized = normalizeTelebirrRef(telebirrRefInput);
    if (normalized.length < 4 || normalized.length > 40) {
      setError('Enter the Telebirr transaction reference number (4-40 characters, e.g. BJU89K2L1M).');
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();

      if (source === 'api') {
        const res = await fetch(`/api/v1/checkout/${encodeURIComponent(txRef)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            telebirrRefNumber: normalized,
            sessionToken,
          }),
        });
        const data = (await res.json()) as {
          session?: CheckoutSessionRecord;
          error?: string;
        };
        if (!res.ok || !data.session) {
          throw new Error(data.error || 'Unable to submit Telebirr reference.');
        }
        setSession(data.session);
        setEditingRef(false);
      } else if (source === 'firestore') {
        await submitCustomerTelebirrRef(txRef, normalized);
        setSession({
          ...session,
          telebirrRefNumber: normalized,
          status: 'submitted_for_confirmation',
          submittedAt: nowIso,
          updatedAt: nowIso,
        });
        setEditingRef(false);
      } else if (source === 'sandbox' && typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as SandboxState;
            parsed.transactions = parsed.transactions.map((t) =>
              t.txRef === txRef
                ? {
                    ...t,
                    telebirrRefNumber: normalized,
                    status: 'submitted_for_confirmation',
                    submittedAt: nowIso,
                    updatedAt: nowIso,
                  }
                : t
            );
            window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(parsed));
          }
        } catch {
          // Ignore corrupt localStorage sandbox data
        }
        setSession({
          ...session,
          telebirrRefNumber: normalized,
          status: 'submitted_for_confirmation',
          submittedAt: nowIso,
          updatedAt: nowIso,
        });
        setEditingRef(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not submit Telebirr reference.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const copyPhone = async () => {
    if (!session) return;
    const ok = await copyTextSafely(session.merchantTelebirrNumber);
    if (ok) {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    }
  };

  if (loading || !minSplashDone) {
    return (
      <div className="relative isolate min-h-screen bg-transparent flex items-center justify-center p-4 sm:p-6">
        <EthiopiaBackdrop variant="console" />
        <BrandLoadingScreen />
      </div>
    );
  }

  return (
    <div className="relative isolate min-h-screen bg-transparent flex flex-col items-center justify-center px-3.5 sm:px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:py-6">
      <EthiopiaBackdrop variant="console" />
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/console"
            className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-950"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Merchant Console
          </Link>
          <span className="text-xs font-medium text-slate-600">
            Telebirr Checkout
          </span>
        </div>

        {!session ? (
          <div className="glass-surface-strong rounded-2xl p-8 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
            <h1 className="text-base font-semibold text-slate-900">
              Checkout Session Not Found
            </h1>
            <p className="text-xs text-slate-600">
              This Telebirr payment link does not exist or has expired.
            </p>
            <Link
              href="/"
              className="inline-flex items-center justify-center px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 glass-cta-emerald rounded-lg"
            >
              Return to BirrGate
            </Link>
          </div>
        ) : (
          <div className="glass-surface-strong mobile-card-shadow rounded-3xl overflow-hidden">
            {/* Merchant & Amount Header with Ambient Glow */}
            <div className="relative overflow-hidden p-6 border-b border-slate-300/50 space-y-4">
              <div
                aria-hidden="true"
                className="mobile-emerald-glow absolute -top-12 -right-12 w-40 h-40 rounded-full"
              />
              <div className="relative space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-900/60">
                  <span className="font-semibold text-slate-900/85 truncate">
                    {session.projectName}
                  </span>
                  <span className="mobile-accent-tint px-2 py-0.5 rounded-full text-[11px] font-medium text-emerald-800 shrink-0">
                    {session.environment === 'live' ? 'Live' : 'Sandbox'}
                  </span>
                </div>
                <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums tracking-tight break-words">
                  {formatEtb(session.amount)}{' '}
                  <span className="text-sm font-semibold text-slate-900/50">ETB</span>
                </p>
                {session.description && (
                  <p className="text-xs text-slate-900/65">{session.description}</p>
                )}
              </div>

              {/* Visual 3-Step Order Progress Timeline */}
              {(() => {
                const activeStep =
                  session.status === 'paid'
                    ? 3
                    : session.status === 'submitted_for_confirmation' ||
                        session.status === 'amount_mismatch'
                      ? 2
                      : 1;
                const steps = [
                  { n: 1, label: 'Send ETB' },
                  { n: 2, label: 'Submit Ref' },
                  { n: 3, label: 'Verified' },
                ];
                return (
                  <ol
                    aria-label="Payment progress"
                    className="relative grid grid-cols-3 gap-2 pt-1"
                  >
                    {steps.map((step) => {
                      const done = activeStep > step.n || session.status === 'paid';
                      const current = activeStep === step.n && session.status !== 'paid';
                      return (
                        <li key={step.n} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              done
                                ? 'bg-emerald-600'
                                : current
                                  ? session.status === 'amount_mismatch'
                                    ? 'bg-rose-500'
                                    : 'bg-amber-500'
                                  : 'bg-slate-900/10'
                            }`}
                          />
                          <p
                            className={`text-[11px] font-medium truncate ${
                              done
                                ? 'text-emerald-800'
                                : current
                                  ? 'text-slate-900 font-semibold'
                                  : 'text-slate-900/45'
                            }`}
                          >
                            {step.n}. {step.label}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                );
              })()}
            </div>

            {/* State-Driven Body */}
            {session.status === 'paid' ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                className="p-6 space-y-5"
              >
                <div className="flex flex-col items-center text-center gap-3 py-2">
                  <div className="relative">
                    <div
                      aria-hidden="true"
                      className="mobile-emerald-glow absolute -inset-4 rounded-full"
                    />
                    <div className="relative w-14 h-14 rounded-2xl bg-emerald-600/12 border border-emerald-500/25 flex items-center justify-center text-emerald-700">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <h1 className="text-lg font-semibold text-slate-900">
                      Telebirr Payment Confirmed
                    </h1>
                    <p className="text-xs text-slate-900/65">
                      Amount and reference verified via Android Telebirr SMS.
                    </p>
                  </div>
                </div>

                <div className="p-4 glass-subtle rounded-2xl space-y-2.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-900/60">Telebirr Reference</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {session.telebirrRefNumber}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-900/60">Paid To</span>
                    <span className="font-medium text-slate-900 text-right">
                      {session.merchantTelebirrName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 pt-2 border-t border-slate-300/40">
                    <span className="text-slate-900/60">Order Ref</span>
                    <span className="font-mono text-[11px] text-slate-900/75 break-all text-right">
                      {session.txRef}
                    </span>
                  </div>
                </div>

                {(() => {
                  const safeReturn = isSafeHttpUrl(session.returnUrl);
                  return safeReturn ? (
                    <a
                      href={safeReturn}
                      className="w-full min-h-[50px] inline-flex items-center justify-center px-5 py-3 text-sm font-semibold text-white mobile-cta-emerald rounded-2xl transition-all"
                    >
                      Continue to Merchant
                    </a>
                  ) : null;
                })()}
              </motion.div>
            ) : session.status === 'amount_mismatch' ? (
              <div className="p-6 space-y-4">
                <div className="flex items-start gap-3 text-rose-800">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <h1 className="text-base font-semibold text-slate-900">
                      Amount Mismatch Detected
                    </h1>
                    <p className="text-xs text-slate-600 mt-1">
                      Telebirr reference <code className="font-mono">{session.telebirrRefNumber}</code> was received, but the transferred ETB amount does not match {formatEtb(session.amount)} ETB. Contact {session.merchantTelebirrName}.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadSession()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 glass-btn rounded-lg"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Status
                </button>
              </div>
            ) : session.status === 'submitted_for_confirmation' ? (
              <div className="p-6 space-y-4">
                <div className="flex items-start gap-3 text-amber-800">
                  <Hourglass className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 animate-pulse" />
                  <div>
                    <h1 className="text-base font-semibold text-slate-900">
                      Awaiting Android SMS Confirmation
                    </h1>
                    <p className="text-xs text-slate-600 mt-1">
                      We received your Telebirr reference number{' '}
                      <code className="font-mono font-semibold text-slate-900 bg-white/70 border border-white/80 px-1 py-0.5 rounded">
                        {session.telebirrRefNumber}
                      </code>
                      . Our Android verifier is confirming the incoming Telebirr SMS for{' '}
                      <span className="font-mono font-medium text-slate-900">
                        {formatEtb(session.amount)} ETB
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 p-3 bg-amber-50/75 border border-amber-200/80 rounded-lg text-xs text-amber-900">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
                  </span>
                  <div className="flex-1">
                    <p className="font-medium">Live Auto-Verification Active</p>
                    <p className="text-[11px] text-amber-800/90 mt-0.5">
                      Checking for Telebirr SMS confirmation every few seconds. This screen will verify and turn green automatically.
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void loadSession()}
                    disabled={loading}
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 glass-btn rounded-lg transition-colors disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${isPolling || loading ? 'animate-spin text-emerald-700' : ''}`} />
                    <span>{isPolling ? 'Checking Status...' : 'Check Confirmation Status'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (session) {
                        setEditingRef(true);
                        setTelebirrRefInput(session.telebirrRefNumber || '');
                        setSession({
                          ...session,
                          status: 'awaiting_payment',
                        });
                      }
                    }}
                    className="w-full text-center text-xs text-slate-500 hover:text-slate-800 py-1 transition-colors"
                  >
                    Entered wrong reference? Edit Telebirr reference number
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 sm:p-6 space-y-5 sm:space-y-6">
                {/* Step 1: Send via Telebirr */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Smartphone className="w-4 h-4 text-emerald-700" />
                    <span>1. Send exact ETB via Telebirr</span>
                  </div>

                  <div className="p-4 glass-subtle rounded-lg space-y-3">
                    <div>
                      <p className="text-[11px] text-slate-500">Receiver Account Name</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {session.merchantTelebirrName}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-500">Telebirr Number</p>
                        <p className="text-base font-mono font-semibold text-slate-900 tabular-nums">
                          {session.merchantTelebirrNumber}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={copyPhone}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-md shrink-0"
                      >
                        {copiedPhone ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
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
                    <p className="text-[11px] text-slate-500">
                      Open Telebirr App or dial <code className="font-mono font-semibold">*127#</code> to transfer{' '}
                      <span className="font-mono font-semibold text-slate-700">
                        {formatEtb(session.amount)} ETB
                      </span>
                      .
                    </p>
                  </div>
                </div>

                {/* Step 2: Enter Reference Number */}
                <form onSubmit={handleSubmitRef} className="space-y-4">
                  <div>
                    <label
                      htmlFor="telebirr-ref-input"
                      className="block text-xs font-semibold text-slate-900 mb-1.5"
                    >
                      2. Enter Telebirr Transaction Reference
                    </label>
                    <input
                      id="telebirr-ref-input"
                      type="text"
                      value={telebirrRefInput}
                      onChange={(e) => setTelebirrRefInput(e.target.value)}
                      placeholder="e.g. BJU89K2L1M"
                      required
                      className="w-full px-3 py-2.5 text-sm font-mono uppercase glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Found in your Telebirr SMS receipt after &ldquo;transaction number is&rdquo;.
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 text-xs font-medium text-rose-800 bg-rose-50/80 border border-rose-200/80 rounded-lg"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[52px] py-3 px-5 text-sm font-semibold text-white mobile-cta-emerald disabled:opacity-60 rounded-2xl transition-all"
                  >
                    {submitting ? 'Submitting Reference...' : 'Confirm I Have Paid'}
                  </button>

                  <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                    Payments go directly to the merchant&apos;s Telebirr account. By submitting, you agree to our{' '}
                    <Link
                      href="/legal/terms"
                      className="text-slate-700 underline underline-offset-2 hover:text-emerald-800"
                    >
                      Terms
                    </Link>
                    ,{' '}
                    <Link
                      href="/legal/privacy"
                      className="text-slate-700 underline underline-offset-2 hover:text-emerald-800"
                    >
                      Privacy Policy
                    </Link>
                    , and{' '}
                    <Link
                      href="/legal/disclaimer"
                      className="text-slate-700 underline underline-offset-2 hover:text-emerald-800"
                    >
                      Disclaimer
                    </Link>
                    .
                  </p>
                </form>
              </div>
            )}
          </div>
        )}

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-600">
            <div className="w-5 h-5 rounded overflow-hidden border border-white/80 bg-white/95 p-0.5 shrink-0">
              <Image
                src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
                alt="BirrGate"
                width={20}
                height={20}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <span>Independent verification by BirrGate · Not affiliated with Telebirr</span>
          </div>
          <LegalFooter compact showBrand={false} />
        </div>
      </div>
    </div>
  );
}
