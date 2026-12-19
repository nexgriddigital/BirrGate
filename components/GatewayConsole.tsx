'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  BookOpen,
  ExternalLink,
  FileText,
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
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLoadingScreen, BRAND_LOADING_MIN_MS } from './BrandLoadingScreen';
import { EthiopiaBackdrop } from './EthiopiaBackdrop';
import { LegalFooter } from './LegalFooter';
import type {
  GatewayEnvironment,
  MerchantProject,
  ReceiptRecord,
  SmsConfirmationRecord,
  TransactionRecord,
  WebhookLogRecord,
} from '@/lib/types';

import { OverviewView } from './OverviewView';
import { ProjectsView } from './ProjectsView';
import { TransactionsView } from './TransactionsView';
import { AndroidVerifierView } from './AndroidVerifierView';
import { ApiDocsView } from './ApiDocsView';
import { SettingsView } from './SettingsView';
import { CreateProjectModal } from './CreateProjectModal';
import { CreatePaymentModal } from './CreatePaymentModal';
import { AnimatedReceiptModal } from './AnimatedReceiptModal';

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

  const isMaster = Boolean(
    user && user.role === 'master' && user.username === 'Amanueal_G'
  );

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
    setWebhookLogs(data.webhookLogs);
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
        setWebhookLogs(data.webhookLogs);
        setReceipts(data.receipts);
        setActiveProjectId((prev) => pickPreferredProjectId(data.projects, prev));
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

  const handleCreateProject = async (input: {
    name: string;
    environment: GatewayEnvironment;
    telebirrNumber: string;
    telebirrAccountName: string;
    webhookUrl?: string;
    returnUrl?: string;
    allowedDeviceIds?: string[];
  }) => {
    const res = await callWorkspaceAction<{
      project: MerchantProject;
      rawSecretKey: string | null;
      requiresMasterApproval: boolean;
    }>({
      action: 'create_project',
      ...input,
    });
    setProjects((prev) => [res.project, ...prev]);
    if (res.project.status === 'active' || !activeProjectId) {
      setActiveProjectId(res.project.id);
    }
    if (
      typeof res.rawSecretKey === 'string' &&
      res.rawSecretKey.startsWith('BG-SECK_')
    ) {
      setRevealedSecret({
        projectId: res.project.id,
        secretKey: res.rawSecretKey,
      });
    } else {
      setRevealedSecret(null);
      setWorkspaceNotice(
        `Project "${res.project.name}" submitted and awaiting Master User (Amanueal_G) approval. Your Secret API Key (BG_SECRET_KEY) and Pairing Code will unlock once Amanueal_G approves it.`
      );
    }
    setActiveTab('projects');
  };

  const handleApproveProject = async (project: MerchantProject) => {
    const res = await callWorkspaceAction<{
      updated: MerchantProject;
      rawSecretKey: string;
    }>({
      action: 'approve_project',
      projectId: project.id,
    });
    setProjects((prev) =>
      prev.map((p) => (p.id === res.updated.id ? res.updated : p))
    );
    setActiveProjectId(res.updated.id);
    if (
      typeof res.rawSecretKey === 'string' &&
      res.rawSecretKey.startsWith('BG-SECK_')
    ) {
      setRevealedSecret({
        projectId: res.updated.id,
        secretKey: res.rawSecretKey,
      });
    }
    setWorkspaceNotice(`Project "${res.updated.name}" approved and activated.`);
  };

  const handleRejectProject = async (project: MerchantProject) => {
    const res = await callWorkspaceAction<{ updated: MerchantProject }>({
      action: 'reject_project',
      projectId: project.id,
    });
    setProjects((prev) =>
      prev.map((p) => (p.id === res.updated.id ? res.updated : p))
    );
    setWorkspaceNotice(`Project "${res.updated.name}" marked as rejected.`);
  };

  const handleClaimProjectSecret = async (project: MerchantProject) => {
    const res = await callWorkspaceAction<{ secretKey: string }>({
      action: 'claim_project_secret',
      projectId: project.id,
    });
    setProjects((prev) =>
      prev.map((p) =>
        p.id === project.id ? { ...p, secretRevealAvailable: false } : p
      )
    );
    if (
      typeof res.secretKey === 'string' &&
      res.secretKey.startsWith('BG-SECK_')
    ) {
      setRevealedSecret({
        projectId: project.id,
        secretKey: res.secretKey,
      });
    }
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
    if (
      typeof res.rawSecretKey === 'string' &&
      res.rawSecretKey.startsWith('BG-SECK_')
    ) {
      setRevealedSecret({
        projectId: res.updated.id,
        secretKey: res.rawSecretKey,
      });
    }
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

  const handleUpdateProjectWebhook = async (
    project: MerchantProject,
    input: { webhookUrl?: string; regenerateSecret?: boolean }
  ) => {
    const res = await callWorkspaceAction<{ updated: MerchantProject }>({
      action: 'update_project_webhook',
      projectId: project.id,
      ...input,
    });
    setProjects((prev) =>
      prev.map((p) => (p.id === res.updated.id ? res.updated : p))
    );
    setWorkspaceNotice(
      input.regenerateSecret
        ? `Webhook secret rotated for "${res.updated.name}".`
        : `Webhook settings updated for "${res.updated.name}".`
    );
  };

  const handleUpdateProjectDeviceIds = async (
    project: MerchantProject,
    deviceIds: string[]
  ) => {
    const res = await callWorkspaceAction<{ updated: MerchantProject }>({
      action: 'update_project_device_ids',
      projectId: project.id,
      deviceIds,
    });
    setProjects((prev) =>
      prev.map((p) => (p.id === res.updated.id ? res.updated : p))
    );
    const count = res.updated.allowedDeviceIds?.length || 0;
    setWorkspaceNotice(
      count > 0
        ? `Updated authorized Android Device IDs (${count}) for "${res.updated.name}".`
        : `Cleared authorized Android Device IDs for "${res.updated.name}".`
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
      setActiveProjectId(
        nextProjects.find((p) => p.status === 'active')?.id ||
          nextProjects[0]?.id ||
          ''
      );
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
        if (!proj.androidPairingCode) continue;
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
          const incomingReceipts = data.receipts ?? [];
          for (const rcpt of incomingReceipts) {
            if (processed.has(rcpt.id)) continue;
            if (rcpt.processed === true) {
              processed.add(rcpt.id);
              saveProcessed(processed);
              if (
                rcpt.matchStatus === 'matched' ||
                rcpt.matchStatus === 'amount_mismatch'
              ) {
                setWorkspaceNotice(
                  `Android device (${rcpt.deviceId}) synced for ${proj.name}: ${rcpt.matchReason || rcpt.matchStatus}`
                );
              }
              continue;
            }
            if (rcpt.matchStatus) {
              // Already evaluated server-side (e.g. ref_not_found buffered for out-of-order checkout submission)
              continue;
            }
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

  if (loadingWorkspace) {
    return (
      <div className="relative isolate min-h-screen bg-transparent flex items-center justify-center p-6">
        <EthiopiaBackdrop variant="console" />
        <BrandLoadingScreen />
      </div>
    );
  }

  return (
    <div className="relative isolate min-h-screen flex flex-col bg-transparent text-slate-900">
      <EthiopiaBackdrop variant="console" />
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 glass-bar pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1320px] mx-auto px-3 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-2 xl:gap-8">
          <div className="flex items-center gap-2 sm:gap-5 xl:gap-7 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center -ml-2 text-slate-700 hover:text-slate-950 rounded-lg hover:bg-white/60 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-2.5 text-left shrink-0"
            >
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
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>

            {projects.length > 0 ? (
              <button
                type="button"
                onClick={() => setNewPaymentOpen(true)}
                className="min-h-[40px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 glass-cta-emerald rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span className="sm:hidden">New Link</span>
                <span className="hidden sm:inline">Create Payment Link</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setNewProjectOpen(true)}
                className="min-h-[40px] px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                New Project
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Workspace & Active Project Context Sub-Bar */}
      {!loadingWorkspace && (
        <div className="glass-subbar">
          <div className="max-w-[1320px] mx-auto px-3.5 sm:px-6 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-600 min-w-0">
              <span className="font-medium text-slate-900 truncate max-w-[200px] sm:max-w-[220px]">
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
              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <label
                  htmlFor="topnav-project-select"
                  className="text-slate-500 whitespace-nowrap shrink-0"
                >
                  Active Project
                </label>
                <select
                  id="topnav-project-select"
                  aria-label="Active Project"
                  value={activeProject?.id || ''}
                  onChange={(e) => setActiveProjectId(e.target.value)}
                  className="flex-1 sm:flex-initial min-w-0 sm:max-w-[240px] min-h-[40px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 text-xs font-medium glass-input rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.environment}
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
            )}
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 glass-overlay"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-[min(86vw,300px)] glass-modal border-y-0 border-l-0 h-full px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] flex flex-col justify-between overflow-y-auto overscroll-contain">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md overflow-hidden border border-white/80 bg-white/95 p-1 shrink-0">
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
                  className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg hover:bg-white/60"
                >
                  <X className="w-5 h-5" />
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
                    className="w-full px-3 py-2 text-xs font-medium glass-input rounded-lg text-slate-900"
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
                      className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                        isActive
                          ? 'bg-emerald-50/80 text-emerald-800 border border-emerald-200/70'
                          : 'text-slate-600 hover:bg-white/60'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="pt-2 border-t border-slate-300/60 space-y-2">
                <Link
                  href="/mobile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50/75 border border-emerald-200/80 hover:bg-emerald-100/80 rounded-lg transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <Smartphone className="w-4 h-4 shrink-0" />
                    Mobile Companion App
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </Link>
                <Link
                  href="/legal"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="w-4 h-4 shrink-0" />
                    Legal &amp; Compliance
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </Link>
                <PWAInstallButton compact className="w-full" />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-300/60 space-y-2">
              <div className="text-xs text-slate-600">
                <p className="font-semibold text-slate-900">{user.name}</p>
                <p className="text-[11px] text-slate-500">
                  {user.username} · {orgDisplayName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 glass-btn rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 px-3.5 sm:px-6 lg:px-8 pt-5 md:pt-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8 max-w-[1320px] w-full mx-auto">
        {workspaceNotice && (
          <div className="mb-5 p-3.5 text-xs font-medium text-emerald-900 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 rounded-xl flex items-center justify-between gap-3">
            <span className="min-w-0 break-words">{workspaceNotice}</span>
            <button
              type="button"
              onClick={() => setWorkspaceNotice(null)}
              className="min-h-[36px] px-2 text-emerald-800 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

          <div key={activeTab}>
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
                isMaster={isMaster}
                revealedSecret={revealedSecret}
                onDismissRevealedSecret={() => setRevealedSecret(null)}
                onSelectProject={(id) => setActiveProjectId(id)}
                onOpenNewProject={() => setNewProjectOpen(true)}
                onRotateKeys={handleRotateKeys}
                onToggleStatus={handleToggleProjectStatus}
                onApproveProject={handleApproveProject}
                onRejectProject={handleRejectProject}
                onClaimSecret={handleClaimProjectSecret}
                onUpdateWebhook={handleUpdateProjectWebhook}
                onUpdateDeviceIds={handleUpdateProjectDeviceIds}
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
          </div>
      </main>

      <LegalFooter className="hidden md:block" />

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Mobile bottom tabs"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 glass-bar-bottom pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-[64px] px-1.5 items-center">
          {(
            [
              { id: 'overview', label: 'Overview', icon: LayoutDashboard },
              { id: 'transactions', label: 'Orders', icon: ArrowLeftRight },
              { id: 'android', label: 'Verifier', icon: Smartphone },
              { id: 'projects', label: 'Projects', icon: KeyRound },
              { id: 'settings', label: 'Settings', icon: Settings },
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
                className={`relative min-h-[48px] min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] leading-tight font-medium transition-colors rounded-2xl ${
                  isActive
                    ? 'text-emerald-800 font-semibold'
                    : 'text-slate-900/55 hover:text-slate-900'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="console-mobile-tab-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-1 inset-y-1 rounded-2xl bg-emerald-600/10 border border-emerald-600/15 -z-10"
                  />
                )}
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {newProjectOpen && (
        <CreateProjectModal
          open={newProjectOpen}
          isMaster={isMaster}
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

      {activeReceipt && (
        <AnimatedReceiptModal
          receipt={activeReceipt}
          open={Boolean(activeReceipt)}
          shareUrl={
            typeof window !== 'undefined'
              ? `${window.location.origin}/pay/${activeReceipt.txRef}`
              : undefined
          }
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
