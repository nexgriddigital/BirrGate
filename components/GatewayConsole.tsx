'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  BookOpen,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useFirebaseAuth } from './FirebaseProvider';
import {
  createFirestorePaymentSession,
  createFirestoreProject,
  deleteFirestoreProject,
  fetchMerchantWorkspace,
  processFirestoreSmsConfirmation,
  rotateFirestoreProjectKeys,
  updateFirestoreProjectStatus,
} from '@/lib/gateway-store';
import { createInitialSandboxState, type SandboxState } from '@/lib/seed-data';
import {
  generateProjectId,
  generateProjectKeys,
  generateTxRef,
} from '@/lib/api-keys';
import { matchPaymentWithSms, parseTelebirrSms } from '@/lib/telebirr-parser';
import { OverviewView } from './OverviewView';
import { ProjectsView } from './ProjectsView';
import { TransactionsView } from './TransactionsView';
import { AndroidVerifierView } from './AndroidVerifierView';
import { ApiDocsView } from './ApiDocsView';
import { CreateProjectModal } from './CreateProjectModal';
import { CreatePaymentModal } from './CreatePaymentModal';
import type {
  GatewayEnvironment,
  MerchantProject,
  SmsConfirmationRecord,
  TransactionRecord,
  TransactionStatus,
  WebhookLogRecord,
} from '@/lib/types';

export type ConsoleTab =
  | 'overview'
  | 'projects'
  | 'transactions'
  | 'android'
  | 'docs';

const SANDBOX_STORAGE_KEY = 'birrgate_sandbox_v2';

function loadSandboxFromStorage(): SandboxState {
  if (typeof window === 'undefined') return createInitialSandboxState();
  try {
    window.localStorage.removeItem('birrgate_sandbox_v1');
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SandboxState;
      if (parsed && Array.isArray(parsed.projects)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage read error
  }
  const initial = createInitialSandboxState();
  try {
    window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // ignore storage write error
  }
  return initial;
}

function saveSandboxToStorage(state: SandboxState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage write error
  }
}

export function GatewayConsole() {
  const { user, authReady, authError, signInWithGoogle, logOut } =
    useFirebaseAuth();

  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<MerchantProject[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [smsConfirmations, setSmsConfirmations] = useState<
    SmsConfirmationRecord[]
  >([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogRecord[]>([]);

  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newPaymentOpen, setNewPaymentOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);
  const [verifierPrefillTx, setVerifierPrefillTx] =
    useState<TransactionRecord | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<{
    projectId: string;
    secretKey: string;
  } | null>(null);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    const syncWorkspace = async () => {
      try {
        if (user) {
          const data = await fetchMerchantWorkspace(user.uid);
          if (cancelled) return;
          setProjects(data.projects);
          setTransactions(data.transactions);
          setSmsConfirmations(data.smsConfirmations);
          setWebhookLogs(data.webhookLogs);
          setActiveProjectId((prev) =>
            data.projects.some((p) => p.id === prev)
              ? prev
              : data.projects[0]?.id || ''
          );
        } else {
          await Promise.resolve();
          if (cancelled) return;
          const sandbox = loadSandboxFromStorage();
          setProjects(sandbox.projects);
          setTransactions(sandbox.transactions);
          setSmsConfirmations(sandbox.smsConfirmations);
          setWebhookLogs(sandbox.webhookLogs);
          setActiveProjectId((prev) =>
            sandbox.projects.some((p) => p.id === prev)
              ? prev
              : sandbox.projects[0]?.id || ''
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingWorkspace(false);
        }
      }
    };

    void syncWorkspace();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Sync sandbox state on window focus (so returning from /pay/[txRef] reflects customer Ref submission)
  useEffect(() => {
    if (user) return;
    const handleFocus = () => {
      const sandbox = loadSandboxFromStorage();
      setProjects(sandbox.projects);
      setTransactions(sandbox.transactions);
      setSmsConfirmations(sandbox.smsConfirmations);
      setWebhookLogs(sandbox.webhookLogs);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  const persistSandbox = useCallback(
    (next: {
      projects?: MerchantProject[];
      transactions?: TransactionRecord[];
      smsConfirmations?: SmsConfirmationRecord[];
      webhookLogs?: WebhookLogRecord[];
    }) => {
      if (user) return;
      saveSandboxToStorage({
        projects: next.projects ?? projects,
        transactions: next.transactions ?? transactions,
        smsConfirmations: next.smsConfirmations ?? smsConfirmations,
        webhookLogs: next.webhookLogs ?? webhookLogs,
      });
    },
    [user, projects, transactions, smsConfirmations, webhookLogs]
  );

  const handleCreateProject = async (input: {
    name: string;
    environment: GatewayEnvironment;
    telebirrNumber: string;
    telebirrAccountName: string;
    webhookUrl?: string;
    returnUrl?: string;
  }) => {
    if (user) {
      const { project, rawSecretKey } = await createFirestoreProject(
        user.uid,
        input
      );
      setProjects((prev) => [project, ...prev]);
      setActiveProjectId(project.id);
      setRevealedSecret({ projectId: project.id, secretKey: rawSecretKey });
      setActiveTab('projects');
      return;
    }

    const { id, slug } = generateProjectId(input.name);
    const bundle = await generateProjectKeys(input.environment);
    const nowIso = new Date().toISOString();
    const project: MerchantProject = {
      id,
      ownerId: 'sandbox_merchant',
      name: input.name,
      slug,
      environment: input.environment,
      telebirrNumber: input.telebirrNumber.replace(/[\s-]/g, ''),
      telebirrAccountName: input.telebirrAccountName,
      webhookUrl: input.webhookUrl,
      returnUrl: input.returnUrl,
      publicKey: bundle.publicKey,
      secretKeyPrefix: bundle.secretKeyPrefix,
      secretKeyHash: bundle.secretKeyHash,
      androidPairingCode: bundle.androidPairingCode,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextProjects = [project, ...projects];
    setProjects(nextProjects);
    setActiveProjectId(project.id);
    setRevealedSecret({ projectId: project.id, secretKey: bundle.secretKey });
    persistSandbox({ projects: nextProjects });
    setActiveTab('projects');
  };

  const handleRotateKeys = async (project: MerchantProject) => {
    if (user) {
      const { updated, rawSecretKey } = await rotateFirestoreProjectKeys(project);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setRevealedSecret({ projectId: updated.id, secretKey: rawSecretKey });
      return;
    }

    const bundle = await generateProjectKeys(project.environment);
    const updated: MerchantProject = {
      ...project,
      publicKey: bundle.publicKey,
      secretKeyPrefix: bundle.secretKeyPrefix,
      secretKeyHash: bundle.secretKeyHash,
      androidPairingCode: bundle.androidPairingCode,
      updatedAt: new Date().toISOString(),
    };
    const nextProjects = projects.map((p) => (p.id === updated.id ? updated : p));
    setProjects(nextProjects);
    setRevealedSecret({ projectId: updated.id, secretKey: bundle.secretKey });
    persistSandbox({ projects: nextProjects });
  };

  const handleToggleProjectStatus = async (project: MerchantProject) => {
    const nextStatus: 'active' | 'paused' =
      project.status === 'active' ? 'paused' : 'active';
    if (user) {
      await updateFirestoreProjectStatus(project.id, nextStatus);
    }
    const nextProjects: MerchantProject[] = projects.map((p) =>
      p.id === project.id ? { ...p, status: nextStatus } : p
    );
    setProjects(nextProjects);
    persistSandbox({ projects: nextProjects });
  };

  const handleDeleteProject = async (projectId: string) => {
    if (user) {
      await deleteFirestoreProject(projectId);
    }
    const nextProjects = projects.filter((p) => p.id !== projectId);
    setProjects(nextProjects);
    if (activeProjectId === projectId) {
      setActiveProjectId(nextProjects[0]?.id || '');
    }
    persistSandbox({ projects: nextProjects });
  };

  const handleCreatePayment = async (input: {
    projectId: string;
    amount: number;
    customerName: string;
    customerEmail?: string;
    description?: string;
  }) => {
    const project = projects.find((p) => p.id === input.projectId);
    if (!project) throw new Error('Selected project not found.');

    if (user) {
      const created = await createFirestorePaymentSession(user.uid, project, input);
      setTransactions((prev) => [created, ...prev]);
      setSelectedTx(created);
      setActiveTab('transactions');
      return;
    }

    const txRef = generateTxRef(project.slug);
    const nowIso = new Date().toISOString();
    const created: TransactionRecord = {
      txRef,
      ownerId: 'sandbox_merchant',
      projectId: project.id,
      projectName: project.name,
      environment: project.environment,
      amount: Math.round(input.amount * 100) / 100,
      currency: 'ETB',
      telebirrPayToNumber: project.telebirrNumber,
      telebirrPayToName: project.telebirrAccountName,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      description: input.description,
      status: 'awaiting_payment',
      webhookStatus: 'none',
      returnUrl: project.returnUrl,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextTxs = [created, ...transactions];
    setTransactions(nextTxs);
    persistSandbox({ transactions: nextTxs });
    setSelectedTx(created);
    setActiveTab('transactions');
  };

  const handleConfirmSms = async (input: {
    project: MerchantProject;
    smsText: string;
    deviceId: string;
  }): Promise<{ matchReason: string; matchStatus: string }> => {
    if (user) {
      const res = await processFirestoreSmsConfirmation(
        user.uid,
        input.project,
        transactions,
        input.smsText,
        input.deviceId
      );
      setSmsConfirmations((prev) => [res.confirmation, ...prev]);
      if (res.updatedTransaction) {
        setTransactions((prev) =>
          prev.map((t) =>
            t.txRef === res.updatedTransaction!.txRef ? res.updatedTransaction! : t
          )
        );
      }
      if (res.webhookLog) {
        setWebhookLogs((prev) => [res.webhookLog!, ...prev]);
      }
      return {
        matchReason: res.matchReason,
        matchStatus: res.confirmation.matchStatus,
      };
    }

    // Sandbox SMS matching
    const parsed = parseTelebirrSms(input.smsText);
    const projectTxs = transactions.filter((t) => t.projectId === input.project.id);
    const match = matchPaymentWithSms(parsed, projectTxs);
    const nowIso = new Date().toISOString();
    const confId = `sms_${Date.now().toString(36)}`;

    const confirmation: SmsConfirmationRecord = {
      id: confId,
      ownerId: 'sandbox_merchant',
      projectId: input.project.id,
      txRef: match.matchedTxRef,
      rawSmsText: input.smsText.trim(),
      senderAddress: 'telebirr',
      parsedAmount: parsed.amount ?? undefined,
      parsedRefNumber: parsed.referenceNumber ?? undefined,
      parsedSenderName: parsed.senderName ?? undefined,
      matchStatus: match.matchStatus,
      deviceId: input.deviceId,
      createdAt: nowIso,
    };

    let nextTxs = transactions;
    let nextLogs = webhookLogs;

    if (
      match.matchedTxRef &&
      (match.matchStatus === 'matched' || match.matchStatus === 'amount_mismatch')
    ) {
      const nextStatus: TransactionStatus =
        match.matchStatus === 'matched' ? 'paid' : 'amount_mismatch';
      const targetTx = transactions.find((t) => t.txRef === match.matchedTxRef);

      if (targetTx && !['paid', 'failed', 'expired'].includes(targetTx.status)) {
        nextTxs = transactions.map((t) =>
          t.txRef === targetTx.txRef
            ? {
                ...t,
                telebirrRefNumber: parsed.referenceNumber ?? t.telebirrRefNumber,
                parsedSmsAmount: parsed.amount ?? undefined,
                status: nextStatus,
                webhookStatus: input.project.webhookUrl ? 'delivered' : 'none',
                confirmedAt: nowIso,
                updatedAt: nowIso,
              }
            : t
        );

        if (input.project.webhookUrl) {
          const event =
            nextStatus === 'paid' ? 'charge.success' : 'charge.mismatch';
          const log: WebhookLogRecord = {
            id: `wh_${Date.now().toString(36)}`,
            ownerId: 'sandbox_merchant',
            projectId: input.project.id,
            txRef: targetTx.txRef,
            event,
            targetUrl: input.project.webhookUrl,
            httpStatus: 200,
            payloadSummary: JSON.stringify({
              event,
              tx_ref: targetTx.txRef,
              amount: targetTx.amount,
              paid_amount: parsed.amount,
              telebirr_ref: parsed.referenceNumber,
            }),
            createdAt: nowIso,
          };
          nextLogs = [log, ...webhookLogs];
        }
      }
    }

    const nextConfs = [confirmation, ...smsConfirmations];
    setSmsConfirmations(nextConfs);
    setTransactions(nextTxs);
    setWebhookLogs(nextLogs);
    persistSandbox({
      smsConfirmations: nextConfs,
      transactions: nextTxs,
      webhookLogs: nextLogs,
    });

    return {
      matchReason: match.reason,
      matchStatus: match.matchStatus,
    };
  };

  const projectsRef = useRef(projects);
  const confirmSmsRef = useRef(handleConfirmSms);
  useEffect(() => {
    projectsRef.current = projects;
    confirmSmsRef.current = handleConfirmSms;
  });

  useEffect(() => {
    if (loadingWorkspace || projects.length === 0) return;

    const processedKey = 'birrgate_processed_android_sms_v1';
    const loadProcessed = (): Set<string> => {
      try {
        const raw = window.localStorage.getItem(processedKey);
        if (raw) {
          const arr = JSON.parse(raw) as unknown;
          if (Array.isArray(arr)) {
            return new Set(arr.filter((x): x is string => typeof x === 'string'));
          }
        }
      } catch {
        // ignore storage error
      }
      return new Set();
    };

    const saveProcessed = (set: Set<string>) => {
      try {
        window.localStorage.setItem(
          processedKey,
          JSON.stringify(Array.from(set).slice(-200))
        );
      } catch {
        // ignore storage error
      }
    };

    const pollIncomingSms = async () => {
      if (document.visibilityState === 'hidden') return;
      const processed = loadProcessed();
      const activeProjects = projectsRef.current.filter((p) => p.status === 'active');

      for (const proj of activeProjects) {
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
            }>;
          };
          const receipts = data.receipts ?? [];
          for (const rcpt of receipts) {
            if (processed.has(rcpt.id)) continue;
            processed.add(rcpt.id);
            saveProcessed(processed);
            const outcome = await confirmSmsRef.current({
              project: proj,
              smsText: rcpt.smsText,
              deviceId: rcpt.deviceId || 'android-device',
            });
            setWorkspaceNotice(
              `Android device (${rcpt.deviceId}) synced for ${proj.name}: ${outcome.matchReason}`
            );
          }
        } catch {
          // ignore transient poll errors
        }
      }
    };

    void pollIncomingSms();
    const timer = window.setInterval(() => {
      void pollIncomingSms();
    }, 6000);

    return () => {
      window.clearInterval(timer);
    };
  }, [loadingWorkspace, projects.length]);

  const navItems: {
    id: ConsoleTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects & Keys', icon: KeyRound },
    { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
    { id: 'android', label: 'Android Verifier', icon: Smartphone },
    { id: 'docs', label: 'API Docs', icon: BookOpen },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 lg:gap-6 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-2.5 text-left shrink-0"
            >
              <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center font-bold text-sm">
                BG
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-bold tracking-tight text-slate-900 leading-none">
                  BirrGate
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-none">
                  Telebirr Gateway
                </p>
              </div>
            </button>

            <nav
              aria-label="Primary navigation"
              className="hidden lg:flex items-center gap-1"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {projects.length > 0 && (
              <select
                id="topnav-project-select"
                aria-label="Active Project"
                value={activeProject?.id || ''}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="hidden md:block max-w-[200px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.environment})
                  </option>
                ))}
              </select>
            )}

            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 max-w-[140px] truncate"
                  title={user.email || ''}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{user.displayName || user.email}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void logOut()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in
              </button>
            )}

            {projects.length > 0 ? (
              <button
                type="button"
                onClick={() => setNewPaymentOpen(true)}
                className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Create Payment Link
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setNewProjectOpen(true)}
                className="px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                New Project
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-full bg-white h-full border-r border-slate-200 p-5 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-md bg-emerald-700 text-white flex items-center justify-center font-bold text-xs">
                    BG
                  </div>
                  <span className="text-base font-bold text-slate-900">BirrGate</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {projects.length > 0 && (
                <div>
                  <label
                    htmlFor="mobile-project-select"
                    className="block text-[11px] font-medium text-slate-500 mb-1.5"
                  >
                    Active Project
                  </label>
                  <select
                    id="mobile-project-select"
                    value={activeProject?.id || ''}
                    onChange={(e) => setActiveProjectId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.environment})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <nav aria-label="Mobile navigation" className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              {user ? (
                <button
                  type="button"
                  onClick={() => void logOut()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out ({user.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign in with Google
                </button>
              )}
              {authError && (
                <p className="text-[11px] text-rose-700">{authError}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-[1280px] w-full mx-auto">
        {authError && (
          <div className="mb-6 p-3.5 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
            {authError}
          </div>
        )}
        {workspaceNotice && (
          <div className="mb-6 p-3.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-4">
            <span>{workspaceNotice}</span>
            <button
              type="button"
              onClick={() => setWorkspaceNotice(null)}
              className="text-emerald-800 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

          {loadingWorkspace ? (
            <div className="space-y-6" aria-label="Loading workspace">
              <div className="h-8 w-64 bg-slate-200/70 rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-28 bg-white border border-slate-200 rounded-xl"
                  />
                ))}
              </div>
              <div className="h-64 bg-white border border-slate-200 rounded-xl" />
            </div>
          ) : (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'overview' && (
                <OverviewView
                  projects={projects}
                  activeProject={activeProject}
                  transactions={transactions}
                  onOpenNewPayment={() =>
                    projects.length > 0
                      ? setNewPaymentOpen(true)
                      : setNewProjectOpen(true)
                  }
                  onOpenNewProject={() => setNewProjectOpen(true)}
                  onNavigateTab={setActiveTab}
                  onSelectTransaction={(tx) => {
                    setSelectedTx(tx);
                    setActiveTab('transactions');
                  }}
                />
              )}

              {activeTab === 'projects' && (
                <ProjectsView
                  projects={projects}
                  activeProjectId={activeProject?.id || ''}
                  revealedSecret={revealedSecret}
                  onDismissRevealedSecret={() => setRevealedSecret(null)}
                  onSelectProject={(id) => setActiveProjectId(id)}
                  onOpenNewProject={() => setNewProjectOpen(true)}
                  onRotateKeys={handleRotateKeys}
                  onToggleStatus={handleToggleProjectStatus}
                  onDeleteProject={handleDeleteProject}
                />
              )}

              {activeTab === 'transactions' && (
                <TransactionsView
                  projects={projects}
                  transactions={transactions}
                  selectedTx={selectedTx}
                  onSelectTx={setSelectedTx}
                  onOpenNewPayment={() =>
                    projects.length > 0
                      ? setNewPaymentOpen(true)
                      : setNewProjectOpen(true)
                  }
                  onSendToAndroidVerifier={(tx) => {
                    setVerifierPrefillTx(tx);
                    setActiveTab('android');
                  }}
                />
              )}

              {activeTab === 'android' && (
                <AndroidVerifierView
                  projects={projects}
                  activeProject={activeProject}
                  transactions={transactions}
                  smsConfirmations={smsConfirmations}
                  webhookLogs={webhookLogs}
                  prefillTx={verifierPrefillTx}
                  onConfirmSms={handleConfirmSms}
                />
              )}

              {activeTab === 'docs' && (
                <ApiDocsView activeProject={activeProject} />
              )}
            </motion.div>
          )}
        </main>

      <CreateProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleCreateProject}
      />

      <CreatePaymentModal
        open={newPaymentOpen}
        projects={projects}
        activeProjectId={activeProject?.id || ''}
        onClose={() => setNewPaymentOpen(false)}
        onCreate={handleCreatePayment}
      />
    </div>
  );
}
