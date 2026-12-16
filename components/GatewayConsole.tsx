'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  BookOpen,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { SignInScreen } from './SignInScreen';
import { OverviewView } from './OverviewView';
import { ProjectsView } from './ProjectsView';
import { TransactionsView } from './TransactionsView';
import { AndroidVerifierView } from './AndroidVerifierView';
import { ApiDocsView } from './ApiDocsView';
import { SettingsView } from './SettingsView';
import { CreateProjectModal } from './CreateProjectModal';
import { CreatePaymentModal } from './CreatePaymentModal';
import { AnimatedReceiptModal } from './AnimatedReceiptModal';
import { BrandLoadingScreen, BRAND_LOADING_MIN_MS } from './BrandLoadingScreen';
import type {
  GatewayEnvironment,
  MerchantProject,
  ReceiptRecord,
  SmsConfirmationRecord,
  TransactionRecord,
  WebhookLogRecord,
} from '@/lib/types';

export type ConsoleTab =
  | 'overview'
  | 'projects'
  | 'transactions'
  | 'android'
  | 'docs'
  | 'settings';

export function GatewayConsole() {
  const { user } = useAuth();
  if (!user) {
    return <SignInScreen />;
  }
  return <AuthenticatedConsole key={user.id} />;
}

function AuthenticatedConsole() {
  const { user, token, settings, logout, authFetch } = useAuth();

  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<MerchantProject[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [smsConfirmations, setSmsConfirmations] = useState<
    SmsConfirmationRecord[]
  >([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);

  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);
  const [minSplashDone, setMinSplashDone] = useState(false);
  const loadingWorkspace = !workspaceLoaded || !minSplashDone;
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newPaymentOpen, setNewPaymentOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptRecord | null>(null);
  const [verifierPrefillTx, setVerifierPrefillTx] =
    useState<TransactionRecord | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<{
    projectId: string;
    secretKey: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMinSplashDone(true);
    }, BRAND_LOADING_MIN_MS);
    return () => window.clearTimeout(timer);
  }, []);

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
    setWebhookLogs(data.webhookLogs);
    setReceipts(data.receipts);
    setActiveProjectId((prev) =>
      data.projects.some((p) => p.id === prev)
        ? prev
        : data.projects[0]?.id || ''
    );
  }, [user, token, authFetch]);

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
        setWebhookLogs(data.webhookLogs);
        setReceipts(data.receipts);
        setActiveProjectId((prev) =>
          data.projects.some((p) => p.id === prev)
            ? prev
            : data.projects[0]?.id || ''
        );
      } finally {
        if (!cancelled) {
          setWorkspaceLoaded(true);
        }
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [user, token, authFetch]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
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

  const handleCreateProject = async (input: {
    name: string;
    environment: GatewayEnvironment;
    telebirrNumber: string;
    telebirrAccountName: string;
    webhookUrl?: string;
    returnUrl?: string;
  }) => {
    const res = await callWorkspaceAction<{
      project: MerchantProject;
      rawSecretKey: string;
    }>({
      action: 'create_project',
      ...input,
    });
    setProjects((prev) => [res.project, ...prev]);
    setActiveProjectId(res.project.id);
    setRevealedSecret({
      projectId: res.project.id,
      secretKey: res.rawSecretKey,
    });
    setActiveTab('projects');
  };

  const handleRotateKeys = async (project: MerchantProject) => {
    const res = await callWorkspaceAction<{
      updated: MerchantProject;
      rawSecretKey: string;
    }>({
      action: 'rotate_keys',
      projectId: project.id,
    });
    setProjects((prev) =>
      prev.map((p) => (p.id === res.updated.id ? res.updated : p))
    );
    setRevealedSecret({
      projectId: res.updated.id,
      secretKey: res.rawSecretKey,
    });
  };

  const handleToggleProjectStatus = async (project: MerchantProject) => {
    const nextStatus = project.status === 'active' ? 'paused' : 'active';
    const res = await callWorkspaceAction<{ updated: MerchantProject }>({
      action: 'toggle_project_status',
      projectId: project.id,
      status: nextStatus,
    });
    setProjects((prev) =>
      prev.map((p) => (p.id === res.updated.id ? res.updated : p))
    );
  };

  const handleDeleteProject = async (projectId: string) => {
    await callWorkspaceAction<{ ok: boolean }>({
      action: 'delete_project',
      projectId,
    });
    const nextProjects = projects.filter((p) => p.id !== projectId);
    setProjects(nextProjects);
    if (activeProjectId === projectId) {
      setActiveProjectId(nextProjects[0]?.id || '');
    }
  };

  const handleCreatePayment = async (input: {
    projectId: string;
    amount: number;
    customerName: string;
    customerEmail?: string;
    description?: string;
  }) => {
    const res = await callWorkspaceAction<{ transaction: TransactionRecord }>({
      action: 'create_payment',
      ...input,
      returnUrl: settings?.defaultReturnUrl,
    });
    setTransactions((prev) => [res.transaction, ...prev]);
    setSelectedTx(res.transaction);
    setActiveTab('transactions');
  };

  const handleWorkspaceReset = useCallback(() => {
    setProjects([]);
    setTransactions([]);
    setSmsConfirmations([]);
    setWebhookLogs([]);
    setReceipts([]);
    setActiveProjectId('');
    setSelectedTx(null);
    setActiveReceipt(null);
    setVerifierPrefillTx(null);
    setRevealedSecret(null);
    setWorkspaceNotice(null);
    try {
      window.localStorage.removeItem('birrgate_processed_android_sms_v2');
    } catch {
      // ignore storage error
    }
  }, []);

  const handleOpenReceiptForTx = useCallback(
    async (tx: TransactionRecord) => {
      if (tx.status !== 'paid') {
        setWorkspaceNotice(
          `Receipt cannot be issued for ${tx.txRef} while status is "${tx.status}".`
        );
        return;
      }

      const existing = receipts.find((r) => r.txRef === tx.txRef);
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
    },
    [receipts, callWorkspaceAction]
  );

  const handleConfirmSms = async (input: {
    project: MerchantProject;
    smsText: string;
    deviceId: string;
  }): Promise<{
    matchReason: string;
    matchStatus: string;
    receipt?: ReceiptRecord;
  }> => {
    const res = await callWorkspaceAction<{
      confirmation: SmsConfirmationRecord;
      updatedTransaction?: TransactionRecord;
      webhookLog?: WebhookLogRecord;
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
    if (res.webhookLog) {
      setWebhookLogs((prev) => [res.webhookLog!, ...prev]);
    }
    if (res.receipt) {
      setReceipts((prev) =>
        prev.some((r) => r.txRef === res.receipt!.txRef)
          ? prev
          : [res.receipt!, ...prev]
      );
      setActiveReceipt(res.receipt);
    }

    return {
      matchReason: res.matchReason,
      matchStatus: res.confirmation.matchStatus,
      receipt: res.receipt,
    };
  };

  const projectsRef = useRef(projects);
  const confirmSmsRef = useRef(handleConfirmSms);
  const loadWorkspaceRef = useRef(loadWorkspace);
  useEffect(() => {
    projectsRef.current = projects;
    confirmSmsRef.current = handleConfirmSms;
    loadWorkspaceRef.current = loadWorkspace;
  });

  useEffect(() => {
    if (!user || loadingWorkspace) return;

    const processedKey = 'birrgate_processed_android_sms_v2';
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

    const pollUpdates = async () => {
      if (document.visibilityState === 'hidden') return;
      const processed = loadProcessed();
      const activeProjects = projectsRef.current.filter(
        (p) => p.status === 'active'
      );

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
          const incomingReceipts = data.receipts ?? [];
          for (const rcpt of incomingReceipts) {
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

      try {
        await loadWorkspaceRef.current();
      } catch {
        // ignore transient refresh errors
      }
    };

    const timer = window.setInterval(() => {
      void pollUpdates();
    }, 6000);

    return () => {
      window.clearInterval(timer);
    };
  }, [user, loadingWorkspace]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileMenuOpen]);

  if (!user) {
    return null;
  }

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
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const orgDisplayName = settings?.organizationName || user.organization;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 xl:gap-8">
          <div className="flex items-center gap-3 sm:gap-5 xl:gap-7 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-2.5 text-left shrink-0"
            >
              <div className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 bg-white p-1 shrink-0">
                <Image
                  src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
                  alt="BirrGate"
                  width={32}
                  height={32}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
                BirrGate
              </span>
            </button>

            <nav
              aria-label="Primary navigation"
              className="hidden lg:flex items-center h-16 gap-4 xl:gap-6 min-w-0 overflow-x-auto"
            >
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className={`h-full inline-flex items-center border-b-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-emerald-700 text-emerald-800'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-950 max-w-[120px] truncate"
                title={`${user.name} (${user.username})`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{user.username}</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>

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

      {/* Workspace & Active Project Context Sub-Bar */}
      {!loadingWorkspace && (
        <div className="bg-white/80 border-b border-slate-200">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-600 min-w-0">
              <span className="font-medium text-slate-900 truncate max-w-[220px]">
                {orgDisplayName}
              </span>
              {activeProject && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    /
                  </span>
                  <span className="text-slate-500 whitespace-nowrap">
                    {activeProject.environment === 'live'
                      ? 'Live Production'
                      : 'Test Sandbox'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                    ·
                  </span>
                  <span className="hidden sm:inline font-mono text-slate-600 whitespace-nowrap">
                    Telebirr {activeProject.telebirrNumber}
                  </span>
                </>
              )}
            </div>

            {projects.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="topnav-project-select"
                  className="text-slate-500 whitespace-nowrap"
                >
                  Active Project
                </label>
                <select
                  id="topnav-project-select"
                  aria-label="Active Project"
                  value={activeProject?.id || ''}
                  onChange={(e) => setActiveProjectId(e.target.value)}
                  className="max-w-[220px] px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.environment})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-full bg-white h-full border-r border-slate-200 p-5 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md overflow-hidden border border-slate-200 bg-white p-1 shrink-0">
                    <Image
                      src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
                      alt="BirrGate"
                      width={32}
                      height={32}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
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
              <div className="text-xs text-slate-600">
                <p className="font-semibold text-slate-900">{user.name}</p>
                <p className="text-[11px] text-slate-500">
                  {user.username} · {orgDisplayName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-[1320px] w-full mx-auto">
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
          <BrandLoadingScreen />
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
                receipts={receipts}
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
                onOpenReceipt={(tx) => void handleOpenReceiptForTx(tx)}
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
                receipts={receipts}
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
                onOpenReceipt={(tx) => void handleOpenReceiptForTx(tx)}
              />
            )}

            {activeTab === 'android' && (
              <AndroidVerifierView
                key={verifierPrefillTx?.txRef || 'default'}
                projects={projects}
                activeProject={activeProject}
                transactions={transactions}
                smsConfirmations={smsConfirmations}
                webhookLogs={webhookLogs}
                prefillTx={verifierPrefillTx}
                onConfirmSms={handleConfirmSms}
                onViewReceipt={(receipt) => setActiveReceipt(receipt)}
              />
            )}

            {activeTab === 'docs' && (
              <ApiDocsView activeProject={activeProject} />
            )}

            {activeTab === 'settings' && (
              <SettingsView onWorkspaceReset={handleWorkspaceReset} />
            )}
          </motion.div>
        )}
      </main>

      {newProjectOpen && (
        <CreateProjectModal
          open={newProjectOpen}
          onClose={() => setNewProjectOpen(false)}
          onCreate={handleCreateProject}
        />
      )}

      {newPaymentOpen && (
        <CreatePaymentModal
          open={newPaymentOpen}
          projects={projects}
          activeProjectId={activeProject?.id || ''}
          onClose={() => setNewPaymentOpen(false)}
          onCreate={handleCreatePayment}
        />
      )}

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
