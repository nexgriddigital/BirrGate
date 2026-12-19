'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Inbox,
  LogOut,
  MessageSquareText,
  PlusCircle,
  Receipt,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { SignInScreen } from './SignInScreen';
import { AnimatedReceiptModal } from './AnimatedReceiptModal';
import { BrandLoadingScreen, BRAND_LOADING_MIN_MS } from './BrandLoadingScreen';
import { EthiopiaBackdrop } from './EthiopiaBackdrop';
import { PWAInstallButton } from './PWAInstallButton';
import { TransactionStatusText } from './StatusIndicator';
import { copyTextSafely } from '@/lib/clipboard';
import { formatEtb } from '@/lib/api-keys';
import { parseTelebirrSms } from '@/lib/telebirr-parser';
import type {
  MerchantProject,
  ReceiptRecord,
  SmsConfirmationRecord,
  TransactionRecord,
  TransactionStatus,
  WebhookLogRecord,
} from '@/lib/types';

type MobileTab = 'collect' | 'verify' | 'orders' | 'account';

const QUICK_ETB_PRESETS = ['100', '250', '500', '1000'];
const QUICK_NOTE_PRESETS = ['Invoice', 'Delivery', 'Subscription', 'Deposit'];

function getCustomerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAvatarTone(status: TransactionStatus): string {
  if (status === 'paid') return 'bg-emerald-500/12 text-emerald-800 border-emerald-500/20';
  if (status === 'submitted_for_confirmation') return 'bg-amber-500/14 text-amber-800 border-amber-500/25';
  if (status === 'amount_mismatch' || status === 'failed') return 'bg-rose-500/12 text-rose-800 border-rose-500/20';
  return 'bg-slate-900/6 text-slate-700 border-slate-900/10';
}

export function MobileCompanionApp() {
  const { user } = useAuth();
  if (!user) {
    return <SignInScreen />;
  }
  return <AuthenticatedMobileApp key={user.id} />;
}

function AuthenticatedMobileApp() {
  const { user, token, settings, logout, authFetch } = useAuth();

  const [activeTab, setActiveTab] = useState<MobileTab>('collect');
  const [projects, setProjects] = useState<MerchantProject[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [smsConfirmations, setSmsConfirmations] = useState<SmsConfirmationRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);
  const [minSplashDone, setMinSplashDone] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Collect (Quick Payment Link) state
  const [amountInput, setAmountInput] = useState('500');
  const [customerNameInput, setCustomerNameInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [creatingLink, setCreatingLink] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [latestCreatedTx, setLatestCreatedTx] = useState<TransactionRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // SMS Verifier state
  const [deviceId, setDeviceId] = useState('android-mobile-companion');
  const [smsText, setSmsText] = useState('');
  const [verifyingSms, setVerifyingSms] = useState(false);
  const [verifyBanner, setVerifyBanner] = useState<{
    status: string;
    message: string;
    receipt?: ReceiptRecord;
  } | null>(null);

  // Orders filter & receipt modal
  const [orderFilter, setOrderFilter] = useState<'all' | TransactionStatus>('all');
  const [activeReceipt, setActiveReceipt] = useState<ReceiptRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadingWorkspace = !workspaceLoaded || !minSplashDone;

  useEffect(() => {
    const timer = window.setTimeout(() => setMinSplashDone(true), BRAND_LOADING_MIN_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const pickPreferredProjectId = useCallback(
    (list: MerchantProject[], prev: string) => {
      if (prev && list.some((p) => p.id === prev)) return prev;
      return list.find((p) => p.status === 'active')?.id || list[0]?.id || '';
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    if (!user || !token) return;
    const res = await authFetch('/api/workspace');
    if (!res.ok) return;
    const data = (await res.json()) as {
      projects: MerchantProject[];
      transactions: TransactionRecord[];
      smsConfirmations: SmsConfirmationRecord[];
      webhookLogs: WebhookLogRecord[];
      receipts: ReceiptRecord[];
    };
    setProjects(data.projects);
    setTransactions(data.transactions);
    setSmsConfirmations(data.smsConfirmations);
    setReceipts(data.receipts);
    setActiveProjectId((prev) => pickPreferredProjectId(data.projects, prev));
  }, [user, token, authFetch, pickPreferredProjectId]);

  useEffect(() => {
    if (!user || !token) return;
    let cancelled = false;
    async function init() {
      try {
        const res = await authFetch('/api/workspace');
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          projects: MerchantProject[];
          transactions: TransactionRecord[];
          smsConfirmations: SmsConfirmationRecord[];
          webhookLogs: WebhookLogRecord[];
          receipts: ReceiptRecord[];
        };
        if (cancelled) return;
        setProjects(data.projects);
        setTransactions(data.transactions);
        setSmsConfirmations(data.smsConfirmations);
        setReceipts(data.receipts);
        setActiveProjectId((prev) => pickPreferredProjectId(data.projects, prev));
      } finally {
        if (!cancelled) setWorkspaceLoaded(true);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [user, token, authFetch, pickPreferredProjectId]);

  useEffect(() => {
    if (!user || !token || !workspaceLoaded) return;
    const handleSync = () => {
      if (document.visibilityState === 'visible') {
        void loadWorkspace();
      }
    };
    window.addEventListener('focus', handleSync);
    window.addEventListener('online', handleSync);
    document.addEventListener('visibilitychange', handleSync);
    const interval = window.setInterval(handleSync, 30_000);
    return () => {
      window.removeEventListener('focus', handleSync);
      window.removeEventListener('online', handleSync);
      document.removeEventListener('visibilitychange', handleSync);
      window.clearInterval(interval);
    };
  }, [user, token, workspaceLoaded, loadWorkspace]);

  const activeProject = useMemo(
    () =>
      projects.find((p) => p.id === activeProjectId) ||
      projects.find((p) => p.status === 'active') ||
      projects[0] ||
      null,
    [projects, activeProjectId]
  );

  const callWorkspaceAction = useCallback(
    async <T,>(payload: Record<string, unknown>): Promise<T> => {
      const res = await authFetch('/api/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as T & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Operation failed.');
      }
      return data;
    },
    [authFetch]
  );

  const handleConfirmSmsInternal = useCallback(
    async (input: {
      project: MerchantProject;
      smsText: string;
      deviceId: string;
    }) => {
      const res = await callWorkspaceAction<{
        confirmation: SmsConfirmationRecord;
        updatedTransaction?: TransactionRecord;
        receipt?: ReceiptRecord;
        matchReason: string;
      }>({
        action: 'confirm_sms',
        projectId: input.project.id,
        smsText: input.smsText,
        deviceId: input.deviceId,
        verificationSource: 'android_sms',
      });

      setSmsConfirmations((prev) => [res.confirmation, ...prev]);
      if (res.updatedTransaction) {
        setTransactions((prev) =>
          prev.map((t) =>
            t.txRef === res.updatedTransaction!.txRef ? res.updatedTransaction! : t
          )
        );
      }
      if (res.receipt) {
        setReceipts((prev) =>
          prev.some((r) => r.txRef === res.receipt!.txRef)
            ? prev
            : [res.receipt!, ...prev]
        );
        setActiveReceipt(res.receipt);
      }
      return res;
    },
    [callWorkspaceAction]
  );

  const projectsRef = useRef(projects);
  const confirmSmsRef = useRef(handleConfirmSmsInternal);
  const loadWorkspaceRef = useRef(loadWorkspace);
  useEffect(() => {
    projectsRef.current = projects;
    confirmSmsRef.current = handleConfirmSmsInternal;
    loadWorkspaceRef.current = loadWorkspace;
  });

  useEffect(() => {
    if (!user || loadingWorkspace) return;
    const processedKey = 'birrgate_processed_android_sms_v2';

    const pollUpdates = async () => {
      if (document.visibilityState === 'hidden') return;
      let processed = new Set<string>();
      try {
        const raw = window.localStorage.getItem(processedKey);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            processed = new Set(parsed.filter((x): x is string => typeof x === 'string'));
          }
        }
      } catch {
        // ignore storage error
      }

      for (const proj of projectsRef.current.filter((p) => p.status === 'active')) {
        try {
          const res = await fetch('/api/v1/telebirr/confirm-sms', {
            headers: { 'X-Android-Pairing-Code': proj.androidPairingCode },
          });
          if (!res.ok) continue;
          const data = (await res.json()) as {
            receipts?: Array<{
              id: string;
              smsText: string;
              deviceId: string;
              processed?: boolean;
              matchStatus?: string;
              matchReason?: string;
            }>;
          };
          for (const rcpt of data.receipts ?? []) {
            if (processed.has(rcpt.id)) continue;
            if (rcpt.processed === true) {
              processed.add(rcpt.id);
              try {
                window.localStorage.setItem(
                  processedKey,
                  JSON.stringify(Array.from(processed).slice(-200))
                );
              } catch {
                // ignore storage error
              }
              if (
                rcpt.matchStatus === 'matched' ||
                rcpt.matchStatus === 'amount_mismatch'
              ) {
                setNotice(
                  `SMS synced for ${proj.name}: ${rcpt.matchReason || rcpt.matchStatus}`
                );
              }
              continue;
            }
            if (rcpt.matchStatus) {
              continue;
            }
            processed.add(rcpt.id);
            try {
              window.localStorage.setItem(
                processedKey,
                JSON.stringify(Array.from(processed).slice(-200))
              );
            } catch {
              // ignore storage error
            }
            const outcome = await confirmSmsRef.current({
              project: proj,
              smsText: rcpt.smsText,
              deviceId: rcpt.deviceId || 'android-device',
            });
            setNotice(`SMS synced for ${proj.name}: ${outcome.matchReason}`);
          }
        } catch {
          // ignore transient poll error
        }
      }

      try {
        await loadWorkspaceRef.current();
      } catch {
        // ignore transient refresh error
      }
    };

    const timer = window.setInterval(() => {
      void pollUpdates();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [user, loadingWorkspace]);

  const liveParsed = useMemo(() => parseTelebirrSms(smsText), [smsText]);

  const receiptByTxRef = useMemo(() => {
    const map = new Map<string, ReceiptRecord>();
    for (const r of receipts) {
      map.set(r.txRef, r);
    }
    return map;
  }, [receipts]);

  const filteredOrders = useMemo(() => {
    return transactions.filter((tx) => {
      if (activeProject && tx.projectId !== activeProject.id) return false;
      if (orderFilter !== 'all' && tx.status !== orderFilter) return false;
      return true;
    });
  }, [transactions, activeProject, orderFilter]);

  const paidTransactions = useMemo(
    () => transactions.filter((t) => t.status === 'paid'),
    [transactions]
  );
  const settledEtb = useMemo(
    () => paidTransactions.reduce((sum, t) => sum + t.amount, 0),
    [paidTransactions]
  );
  const pendingSmsCount = useMemo(
    () => transactions.filter((t) => t.status === 'submitted_for_confirmation').length,
    [transactions]
  );

  const copyText = async (id: string, value: string | null | undefined) => {
    const ok = await copyTextSafely(value);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const getCheckoutPath = (tx: TransactionRecord) =>
    tx.checkoutToken
      ? `/pay/${tx.txRef}?session=${encodeURIComponent(tx.checkoutToken)}`
      : `/pay/${tx.txRef}`;

  const handleCreateQuickPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setCollectError(null);
    if (!activeProject) {
      setCollectError('Create a project in the web console first.');
      return;
    }
    if (activeProject.status !== 'active') {
      setCollectError(
        activeProject.status === 'pending_approval'
          ? 'This project is awaiting Master User (Amanueal_G) approval.'
          : 'Selected project must be active before creating payment links.'
      );
      return;
    }
    const parsedAmount = Number.parseFloat(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10_000_000) {
      setCollectError('Enter a valid ETB amount greater than 0.');
      return;
    }
    if (!customerNameInput.trim()) {
      setCollectError('Enter the customer name.');
      return;
    }

    setCreatingLink(true);
    try {
      const res = await callWorkspaceAction<{ transaction: TransactionRecord }>({
        action: 'create_payment',
        projectId: activeProject.id,
        amount: parsedAmount,
        customerName: customerNameInput.trim(),
        description: descInput.trim() || undefined,
        returnUrl: settings?.defaultReturnUrl,
      });
      setTransactions((prev) => [res.transaction, ...prev]);
      setLatestCreatedTx(res.transaction);
      setCustomerNameInput('');
      setDescInput('');
    } catch (err) {
      setCollectError(
        err instanceof Error ? err.message : 'Unable to create payment link.'
      );
    } finally {
      setCreatingLink(false);
    }
  };

  const handleShareCheckout = async (tx: TransactionRecord) => {
    const url = `${window.location.origin}${getCheckoutPath(tx)}`;
    const text = `Pay ${formatEtb(tx.amount)} ETB via Telebirr to ${tx.telebirrPayToName} (${tx.telebirrPayToNumber}): ${url}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `Telebirr Payment — ${formatEtb(tx.amount)} ETB`,
          text,
          url,
        });
        return;
      }
    } catch {
      // fall back to clipboard copy
    }
    copyText(`share-${tx.txRef}`, url);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard?.readText();
      if (clip && clip.trim()) {
        setSmsText(clip.trim());
      } else {
        setNotice('Clipboard is empty. Copy a Telebirr SMS first.');
      }
    } catch {
      setNotice('Clipboard paste requires browser permission. Paste directly into the SMS box.');
    }
  };

  const handleFillPendingOrder = (tx?: TransactionRecord) => {
    const candidate =
      tx ||
      transactions.find(
        (t) =>
          (!activeProject || t.projectId === activeProject.id) &&
          t.status === 'submitted_for_confirmation'
      ) ||
      transactions.find((t) => t.status === 'submitted_for_confirmation') ||
      transactions.find((t) => t.status === 'awaiting_payment');

    if (!candidate) {
      setNotice('No pending order found to pre-fill.');
      return;
    }
    if (candidate.projectId !== activeProjectId) {
      setActiveProjectId(candidate.projectId);
    }
    const ref = candidate.telebirrRefNumber || 'BJU89K2L1M';
    setSmsText(
      `Dear Customer, You have received ETB ${candidate.amount.toFixed(2)} from ${candidate.customerName} (251922334455) on 15/12/2026 14:20:00. Your transaction number is ${ref}. Your current balance is ETB 24,500.00.`
    );
    setVerifyBanner(null);
    setActiveTab('verify');
  };

  const handleVerifySmsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    if (activeProject.status !== 'active') {
      setVerifyBanner({
        status: 'error',
        message:
          activeProject.status === 'pending_approval'
            ? 'This project is awaiting Master User (Amanueal_G) approval.'
            : 'Target project must be approved and active before verifying SMS.',
      });
      return;
    }
    setVerifyingSms(true);
    setVerifyBanner(null);
    try {
      const outcome = await handleConfirmSmsInternal({
        project: activeProject,
        smsText,
        deviceId: deviceId.trim() || 'android-mobile-companion',
      });
      setVerifyBanner({
        status: outcome.confirmation.matchStatus,
        message: outcome.matchReason,
        receipt: outcome.receipt,
      });
    } catch (err) {
      setVerifyBanner({
        status: 'error',
        message: err instanceof Error ? err.message : 'SMS verification failed.',
      });
    } finally {
      setVerifyingSms(false);
    }
  };

  const handleOpenReceipt = async (tx: TransactionRecord) => {
    if (tx.status !== 'paid') return;
    const existing = receiptByTxRef.get(tx.txRef);
    if (existing) {
      setActiveReceipt(existing);
      return;
    }
    const res = await callWorkspaceAction<{ receipt: ReceiptRecord }>({
      action: 'ensure_receipt',
      txRef: tx.txRef,
    });
    setReceipts((prev) =>
      prev.some((r) => r.txRef === res.receipt.txRef)
        ? prev
        : [res.receipt, ...prev]
    );
    setActiveReceipt(res.receipt);
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await loadWorkspace();
    } finally {
      setRefreshing(false);
    }
  };

  if (!user) return null;

  const orgName = settings?.organizationName || user.organization;

  return (
    <div className="relative isolate min-h-screen bg-transparent text-slate-900 flex flex-col">
      <EthiopiaBackdrop variant="console" />
      {/* Compact Mobile Top App Bar (56px) */}
      <header className="sticky top-0 z-30 glass-bar pt-[env(safe-area-inset-top)]">
        <div className="max-w-3xl mx-auto h-14 px-3.5 sm:px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden border border-white/80 bg-white/95 p-1 shrink-0">
              <Image
                src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
                alt="BirrGate"
                width={32}
                height={32}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-slate-900 leading-none truncate">
                BirrGate Mobile
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-none truncate">
                {orgName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              aria-label="Refresh workspace"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg hover:bg-white/60"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? 'animate-spin text-emerald-700' : ''}`}
              />
            </button>
            <Link
              href="/console"
              className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg whitespace-nowrap"
            >
              <span>Console</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </header>

      {/* Scrollable Mobile Content Area */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-3.5 sm:px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] space-y-5">
        {notice && (
          <div className="p-3.5 text-xs font-medium text-emerald-900 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 rounded-xl flex items-center justify-between gap-3">
            <span className="min-w-0 break-words">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="min-h-[36px] px-2 text-emerald-800 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active Project Selector Strip */}
        {!loadingWorkspace && projects.length > 0 && (
          <div className="glass-surface rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="mobile-companion-project"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Active Telebirr Project
              </label>
              <select
                id="mobile-companion-project"
                value={activeProject?.id || ''}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-xs font-medium glass-input rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.environment.toUpperCase()} · {p.telebirrNumber}
                    {p.status === 'pending_approval'
                      ? ' · Pending Approval'
                      : p.status === 'rejected'
                        ? ' · Rejected'
                        : p.status === 'paused'
                          ? ' · Paused'
                          : ''}
                    )
                  </option>
                ))}
              </select>
            </div>

            {activeProject && (
              <div className="flex items-center justify-between sm:justify-end gap-2 pt-1 sm:pt-4">
                {activeProject.status === 'pending_approval' ||
                activeProject.status === 'rejected' ? (
                  <span className="text-[11px] font-medium text-amber-800">
                    {activeProject.status === 'rejected'
                      ? 'Locked (Rejected)'
                      : 'Pending Master Approval'}
                  </span>
                ) : (
                  <>
                    <code className="text-[11px] font-mono text-slate-600 truncate">
                      {activeProject.androidPairingCode}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        copyText('pairing', activeProject.androidPairingCode)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 glass-btn rounded-lg whitespace-nowrap shrink-0"
                    >
                      {copiedId === 'pairing' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Pairing
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5"
          >
            {activeTab === 'collect' && (
              <>
                {/* Hero Settled Balance Card (60/30/10 + Ambient Glow + Value > Label) */}
                <div className="relative overflow-hidden glass-surface mobile-card-shadow rounded-3xl p-6 space-y-5">
                  <div
                    aria-hidden="true"
                    className="mobile-emerald-glow absolute -top-12 -right-12 w-44 h-44 rounded-full"
                  />
                  <div className="relative flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900/60">
                        Total Settled Volume
                      </p>
                      <p className="mt-2 text-3xl font-bold font-mono tabular-nums tracking-tight text-slate-900 break-words">
                        {formatEtb(settledEtb)}
                        <span className="ml-1.5 text-sm font-semibold text-slate-900/50">
                          ETB
                        </span>
                      </p>
                    </div>
                    <span className="mobile-accent-tint inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-emerald-800 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      {paidTransactions.length} paid
                    </span>
                  </div>

                  {/* Interactive Awaiting SMS Nudge Strip */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('verify')}
                    className={`relative w-full min-h-[52px] flex items-center justify-between gap-3 px-4 py-3 rounded-2xl transition-all active:scale-[0.99] text-left ${
                      pendingSmsCount > 0
                        ? 'bg-amber-500/10 border border-amber-500/25 hover:bg-amber-500/15'
                        : 'mobile-accent-tint hover:bg-emerald-700/8'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          pendingSmsCount > 0
                            ? 'bg-amber-500/15 text-amber-800'
                            : 'bg-emerald-600/12 text-emerald-800'
                        }`}
                      >
                        <MessageSquareText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 leading-tight">
                          {pendingSmsCount > 0
                            ? `${pendingSmsCount} payment${pendingSmsCount === 1 ? '' : 's'} awaiting SMS`
                            : 'SMS verifier ready'}
                        </p>
                        <p className="text-xs text-slate-900/60 truncate mt-0.5">
                          {pendingSmsCount > 0
                            ? 'Tap to confirm incoming Telebirr SMS'
                            : 'Paste any incoming Telebirr SMS to verify'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-900/45 shrink-0" />
                  </button>
                </div>

                {/* Quick Payment Link Form (8-pt spacing + Selection Over Input) */}
                <section className="glass-surface mobile-card-shadow rounded-3xl p-6 space-y-6">
                  <div>
                    <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                      Quick Telebirr Request
                    </h1>
                    <p className="text-xs text-slate-900/60 mt-1">
                      Tap a preset or enter an amount to share a hosted ETB link.
                    </p>
                  </div>

                  {projects.length === 0 ? (
                    <div className="p-6 glass-subtle rounded-2xl text-center space-y-4">
                      <div className="w-12 h-12 rounded-2xl mobile-accent-tint flex items-center justify-center mx-auto text-emerald-800">
                        <CreditCard className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-slate-900">
                          Set up your first Telebirr project
                        </p>
                        <p className="text-xs text-slate-900/60 leading-relaxed max-w-xs mx-auto">
                          Create a project in the console to generate your keys and start collecting ETB payments here.
                        </p>
                      </div>
                      <Link
                        href="/console"
                        className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white mobile-cta-emerald rounded-2xl transition-all"
                      >
                        Open Console to Create Project
                        <ArrowUpRight className="w-4 h-4" />
                      </Link>
                    </div>
                  ) : (
                    <form onSubmit={handleCreateQuickPayment} className="space-y-5">
                      {activeProject && activeProject.status !== 'active' && (
                        <div className="p-3.5 text-xs font-medium text-amber-900 bg-amber-50/80 border border-amber-200/80 rounded-2xl">
                          {activeProject.status === 'pending_approval'
                            ? 'Awaiting Master User (Amanueal_G) approval before this project can generate Telebirr payment links.'
                            : activeProject.status === 'rejected'
                              ? 'This project was rejected by the Master Administrator.'
                              : 'This project is paused. Activate it in the console first.'}
                        </div>
                      )}
                      <div>
                        <label
                          htmlFor="mobile-collect-amount"
                          className="block text-xs font-medium text-slate-900/70 mb-2"
                        >
                          Amount (ETB)
                        </label>
                        <div className="grid grid-cols-4 gap-2 mb-3">
                          {QUICK_ETB_PRESETS.map((preset) => {
                            const active = amountInput === preset;
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setAmountInput(preset)}
                                className={`min-h-[44px] rounded-2xl text-xs font-mono font-semibold transition-all active:scale-[0.97] ${
                                  active
                                    ? 'mobile-cta-emerald text-white border border-transparent'
                                    : 'mobile-accent-tint text-slate-900/85 hover:bg-emerald-700/10'
                                }`}
                              >
                                {preset}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          id="mobile-collect-amount"
                          type="number"
                          step="0.01"
                          min="1"
                          required
                          value={amountInput}
                          onChange={(e) => setAmountInput(e.target.value)}
                          className="w-full min-h-[52px] px-4 py-3 text-xl font-bold font-mono tabular-nums glass-input rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="mobile-collect-customer"
                          className="block text-xs font-medium text-slate-900/70 mb-2"
                        >
                          Customer Name
                        </label>
                        <input
                          id="mobile-collect-customer"
                          type="text"
                          required
                          value={customerNameInput}
                          onChange={(e) => setCustomerNameInput(e.target.value)}
                          placeholder="e.g. Abebe Bikila"
                          className="w-full min-h-[48px] px-4 py-3 text-sm glass-input rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="mobile-collect-desc"
                          className="block text-xs font-medium text-slate-900/70 mb-2"
                        >
                          Note / Order Ref (optional)
                        </label>
                        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-2">
                          {QUICK_NOTE_PRESETS.map((note) => {
                            const selected = descInput === note;
                            return (
                              <button
                                key={note}
                                type="button"
                                onClick={() => setDescInput(selected ? '' : note)}
                                className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all active:scale-[0.97] ${
                                  selected
                                    ? 'bg-slate-900/85 text-white border border-slate-900'
                                    : 'mobile-accent-tint text-slate-900/75'
                                }`}
                              >
                                {note}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          id="mobile-collect-desc"
                          type="text"
                          value={descInput}
                          onChange={(e) => setDescInput(e.target.value)}
                          placeholder="Invoice #402"
                          className="w-full min-h-[48px] px-4 py-3 text-sm glass-input rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>

                      {collectError && (
                        <div
                          role="alert"
                          className="p-3.5 text-xs font-medium text-rose-800 bg-rose-50/80 border border-rose-200/80 rounded-2xl"
                        >
                          {collectError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={creatingLink || activeProject?.status !== 'active'}
                        className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-white mobile-cta-emerald disabled:opacity-60 rounded-2xl transition-all"
                      >
                        <PlusCircle className="w-4 h-4" />
                        {creatingLink ? 'Generating Link...' : 'Generate Telebirr Link'}
                      </button>
                    </form>
                  )}

                  {/* Peak-End Celebratory Success Card */}
                  {latestCreatedTx && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.96, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                      className="relative overflow-hidden p-5 bg-emerald-50/80 backdrop-blur-md border border-emerald-500/25 rounded-2xl space-y-4"
                    >
                      <div
                        aria-hidden="true"
                        className="mobile-emerald-glow absolute -top-10 -left-10 w-36 h-36 rounded-full"
                      />
                      <div className="relative flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-emerald-600/15 text-emerald-700 flex items-center justify-center shrink-0">
                            <Sparkles className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-emerald-900 truncate">
                              Link ready for {latestCreatedTx.customerName}
                            </p>
                            <p className="text-xl font-mono font-bold text-emerald-950 tabular-nums leading-tight mt-0.5">
                              {formatEtb(latestCreatedTx.amount)}{' '}
                              <span className="text-xs font-semibold text-emerald-800/75">
                                ETB
                              </span>
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="relative grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleShareCheckout(latestCreatedTx)}
                          className="min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white mobile-cta-emerald rounded-xl transition-all"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          {copiedId === `share-${latestCreatedTx.txRef}`
                            ? 'Copied Link!'
                            : 'Share Link'}
                        </button>
                        <Link
                          href={getCheckoutPath(latestCreatedTx)}
                          className="min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-800 glass-btn rounded-xl"
                        >
                          Open Checkout
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </motion.div>
                  )}
                </section>
              </>
            )}

            {activeTab === 'verify' && (
              <section className="space-y-4">
                <form
                  onSubmit={handleVerifySmsSubmit}
                  className="glass-surface rounded-2xl p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-emerald-700" />
                      <h1 className="text-base font-semibold text-slate-900">
                        Telebirr SMS Verifier
                      </h1>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePasteFromClipboard()}
                        className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        Paste
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFillPendingOrder()}
                        className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50/75 border border-emerald-200/80 hover:bg-emerald-100/85 rounded-lg"
                      >
                        Fill Pending
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="mobile-device-id"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Android Device ID
                    </label>
                    <input
                      id="mobile-device-id"
                      type="text"
                      value={deviceId}
                      onChange={(e) => setDeviceId(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono glass-input rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mobile-sms-text"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Incoming Telebirr SMS Receipt
                    </label>
                    <textarea
                      id="mobile-sms-text"
                      rows={4}
                      required
                      value={smsText}
                      onChange={(e) => setSmsText(e.target.value)}
                      placeholder="Paste incoming Telebirr SMS here (e.g. You have received ETB 500.00... Your transaction number is ...)"
                      className="w-full px-3.5 py-2.5 text-xs font-mono glass-input rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  {/* Visual 3-Step SMS Extraction Readiness Strip */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      {
                        label: 'SMS Format',
                        value: liveParsed.ok ? 'Valid' : 'Waiting',
                        ready: liveParsed.ok,
                      },
                      {
                        label: 'Amount',
                        value:
                          liveParsed.amount !== null
                            ? `${formatEtb(liveParsed.amount)}`
                            : '—',
                        ready: liveParsed.amount !== null,
                      },
                      {
                        label: 'Telebirr Ref',
                        value: liveParsed.referenceNumber
                          ? liveParsed.referenceNumber.slice(0, 10)
                          : '—',
                        ready: Boolean(liveParsed.referenceNumber),
                      },
                    ].map((step) => (
                      <div
                        key={step.label}
                        className={`p-3 rounded-2xl border transition-colors min-w-0 ${
                          step.ready
                            ? 'bg-emerald-500/8 border-emerald-500/25'
                            : 'glass-subtle border-white/60'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                              step.ready ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          />
                          <p className="text-[10px] font-medium text-slate-900/60 truncate">
                            {step.label}
                          </p>
                        </div>
                        <p className="mt-1 text-xs font-mono font-semibold text-slate-900 truncate">
                          {step.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  {verifyBanner && (
                    <div
                      role="status"
                      className={`p-3.5 rounded-xl border text-xs font-medium space-y-2 ${
                        verifyBanner.status === 'matched'
                          ? 'bg-emerald-50/75 backdrop-blur-md border-emerald-200/80 text-emerald-900'
                          : verifyBanner.status === 'amount_mismatch' ||
                              verifyBanner.status === 'error'
                            ? 'bg-rose-50/75 backdrop-blur-md border-rose-200/80 text-rose-900'
                            : 'bg-amber-50/75 backdrop-blur-md border-amber-200/80 text-amber-900'
                      }`}
                    >
                      <p>{verifyBanner.message}</p>
                      {verifyBanner.receipt && (
                        <button
                          type="button"
                          onClick={() => setActiveReceipt(verifyBanner.receipt!)}
                          className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          Open Receipt ({verifyBanner.receipt.receiptNumber})
                        </button>
                      )}
                    </div>
                  )}

                  {activeProject && activeProject.status !== 'active' && (
                    <div className="p-3 text-xs font-medium text-amber-900 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-xl">
                      {activeProject.status === 'pending_approval'
                        ? 'Awaiting Master User (Amanueal_G) approval before SMS verification can run on this project.'
                        : activeProject.status === 'rejected'
                          ? 'This project was rejected by the Master Administrator.'
                          : 'This project is paused. Activate it in the console first.'}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      verifyingSms ||
                      !activeProject ||
                      activeProject.status !== 'active'
                    }
                    className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-white mobile-cta-emerald disabled:opacity-60 rounded-2xl transition-all"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {verifyingSms ? 'Verifying SMS...' : 'Verify & Issue Receipt'}
                  </button>
                </form>

                {/* Recent SMS Confirmations */}
                <div className="glass-surface rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-300/55">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Recent SMS Verifications
                    </h2>
                  </div>
                  {smsConfirmations.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">
                      No incoming Telebirr SMS verifications recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-300/55">
                      {smsConfirmations.slice(0, 5).map((item) => (
                        <div key={item.id} className="p-4 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-semibold text-slate-900">
                              {item.parsedRefNumber || 'No Ref'} ·{' '}
                              {typeof item.parsedAmount === 'number'
                                ? `${formatEtb(item.parsedAmount)} ETB`
                                : '—'}
                            </span>
                            <span className="text-slate-600 capitalize">
                              {item.matchStatus.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 line-clamp-2">
                            {item.rawSmsText}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {activeTab === 'orders' && (
              <section className="space-y-4">
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none -mx-3.5 px-3.5 sm:mx-0 sm:px-0 pb-1">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'submitted_for_confirmation', label: 'Submitted' },
                      { id: 'paid', label: 'Paid' },
                      { id: 'awaiting_payment', label: 'Awaiting' },
                      { id: 'amount_mismatch', label: 'Mismatch' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOrderFilter(tab.id)}
                      className={`min-h-[40px] px-3.5 py-1.5 text-xs font-medium rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                        orderFilter === tab.id
                          ? 'bg-slate-900/80 text-white backdrop-blur-md border border-white/20 shadow-sm'
                          : 'glass-btn text-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="glass-surface mobile-card-shadow rounded-3xl p-8 text-center space-y-4">
                    <div className="w-12 h-12 rounded-2xl mobile-accent-tint flex items-center justify-center mx-auto text-emerald-800">
                      <Inbox className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        No matching Telebirr orders
                      </p>
                      <p className="text-xs text-slate-900/60 max-w-xs mx-auto leading-relaxed">
                        {orderFilter === 'all'
                          ? 'Generate a payment link in Collect and it will appear here right away.'
                          : 'Try switching filters or create a fresh payment request.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('collect')}
                      className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white mobile-cta-emerald rounded-2xl transition-all"
                    >
                      <PlusCircle className="w-4 h-4" />
                      Create Payment Link
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredOrders.map((tx) => {
                      const receipt = receiptByTxRef.get(tx.txRef);
                      return (
                        <article
                          key={tx.txRef}
                          className="glass-surface mobile-card-shadow rounded-3xl p-5 space-y-4"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                aria-hidden="true"
                                className={`w-10 h-10 rounded-2xl border flex items-center justify-center text-xs font-bold shrink-0 ${getAvatarTone(
                                  tx.status
                                )}`}
                              >
                                {getCustomerInitials(tx.customerName)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {tx.customerName}
                                </p>
                                <p className="text-[11px] font-mono text-slate-900/55 truncate mt-0.5">
                                  {tx.telebirrRefNumber || tx.txRef}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-base font-bold font-mono tabular-nums text-slate-900">
                                {formatEtb(tx.amount)}
                                <span className="ml-1 text-[11px] font-medium text-slate-900/55">
                                  ETB
                                </span>
                              </p>
                              <div className="mt-0.5 flex justify-end">
                                <TransactionStatusText status={tx.status} />
                              </div>
                            </div>
                          </div>

                          {receipt && (
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-900/60 border-t border-slate-300/45 pt-3">
                              <span>Issued Receipt</span>
                              <span className="font-mono font-semibold text-emerald-800">
                                {receipt.receiptNumber}
                              </span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {tx.status === 'paid' && (
                              <button
                                type="button"
                                onClick={() => void handleOpenReceipt(tx)}
                                className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white mobile-cta-emerald rounded-2xl transition-all"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                View Receipt
                              </button>
                            )}
                            {tx.status === 'submitted_for_confirmation' && (
                              <button
                                type="button"
                                onClick={() => handleFillPendingOrder(tx)}
                                className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-500/12 border border-amber-500/25 hover:bg-amber-500/18 rounded-2xl transition-colors"
                              >
                                <Smartphone className="w-3.5 h-3.5" />
                                Verify SMS
                              </button>
                            )}
                            <Link
                              href={getCheckoutPath(tx)}
                              className="min-h-[46px] inline-flex items-center justify-center gap-1 px-4 py-2 text-xs font-semibold text-slate-800 glass-btn rounded-2xl"
                            >
                              Checkout
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'account' && (
              <section className="space-y-4">
                <div className="glass-surface mobile-card-shadow rounded-3xl p-6 space-y-5">
                  <div className="flex items-center gap-4 pb-5 border-b border-slate-300/45">
                    <div className="w-14 h-14 rounded-2xl mobile-accent-tint flex items-center justify-center text-emerald-800 text-base font-bold shrink-0">
                      {getCustomerInitials(user.name)}
                    </div>
                    <div className="min-w-0">
                      <h1 className="text-lg font-semibold text-slate-900 truncate">
                        {user.name}
                      </h1>
                      <p className="text-xs text-slate-900/60 truncate mt-0.5">
                        {user.username} · {orgName}
                      </p>
                    </div>
                  </div>

                  <dl className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Access Role</dt>
                      <dd className="font-semibold text-emerald-800 capitalize">
                        {user.role === 'master' ? 'Master User' : user.role}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Strict ETB Match</dt>
                      <dd className="font-medium text-slate-900">
                        {settings?.strictAmountMatch ?? true ? 'Enabled' : 'Relaxed'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Auto-Issue Receipt</dt>
                      <dd className="font-medium text-slate-900">
                        {settings?.autoIssueReceiptOnSmsMatch ?? true
                          ? 'Enabled'
                          : 'Manual'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Public Sign-Up</dt>
                      <dd className="text-slate-700">Blocked</dd>
                    </div>
                  </dl>
                </div>

                <div className="glass-surface rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Mobile App & Console Controls
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Install BirrGate on your phone home screen for standalone full-screen operation, or open the desktop console for user provisioning and Reset &amp; Recovery.
                  </p>
                  <div className="flex flex-col gap-2.5 pt-1">
                    <PWAInstallButton className="w-full" />
                    <Link
                      href="/console"
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 glass-btn rounded-xl transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Open Full Merchant Console
                    </Link>
                    <Link
                      href="/legal"
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 glass-btn rounded-xl transition-colors"
                    >
                      <FileText className="w-4 h-4" />
                      Legal &amp; Compliance
                    </Link>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-rose-700 bg-rose-50/75 backdrop-blur-md border border-rose-200/80 hover:bg-rose-100 rounded-xl transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign out
                    </button>
                  </div>
                </div>
              </section>
            )}
          </motion.div>
      </main>

      {/* Mobile Bottom Tab Bar (56px + safe area) */}
      <nav
        aria-label="Mobile companion navigation"
        className="fixed bottom-0 left-0 right-0 z-40 glass-bar-bottom pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-3xl mx-auto grid grid-cols-4 h-[64px] px-2 items-center">
          {(
            [
              { id: 'collect', label: 'Collect', icon: CreditCard },
              { id: 'verify', label: 'Verify SMS', icon: Smartphone },
              { id: 'orders', label: 'Orders', icon: ArrowLeftRight },
              { id: 'account', label: 'Account', icon: User },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[48px] min-w-0 flex flex-col items-center justify-center gap-0.5 transition-colors rounded-2xl ${
                  isActive
                    ? 'text-emerald-800 font-semibold'
                    : 'text-slate-900/55 hover:text-slate-900'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-companion-tab-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-1.5 inset-y-1 rounded-2xl bg-emerald-600/10 border border-emerald-600/15 -z-10"
                  />
                )}
                <Icon className="w-[19px] h-[19px] shrink-0" />
                <span className="text-[11px] leading-tight tracking-tight truncate max-w-full px-1">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <AnimatedReceiptModal
        receipt={activeReceipt}
        open={Boolean(activeReceipt)}
        shareUrl={
          activeReceipt && typeof window !== 'undefined'
            ? `${window.location.origin}/pay/${activeReceipt.txRef}`
            : undefined
        }
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
}
