'use client';

import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trash2,
  Webhook,
  XCircle,
} from 'lucide-react';
import { copyTextSafely } from '@/lib/clipboard';
import { useGatewayApiBaseUrl } from '@/hooks/useGatewayApiBaseUrl';
import type { MerchantProject, ProjectStatus } from '@/lib/types';

interface ProjectsViewProps {
  projects: MerchantProject[];
  activeProjectId: string;
  isMaster?: boolean;
  revealedSecret: { projectId: string; secretKey: string } | null;
  onDismissRevealedSecret: () => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onRotateKeys: (project: MerchantProject) => Promise<void>;
  onToggleStatus: (project: MerchantProject) => Promise<void>;
  onApproveProject?: (project: MerchantProject) => Promise<void>;
  onRejectProject?: (project: MerchantProject) => Promise<void>;
  onClaimSecret?: (project: MerchantProject) => Promise<void>;
  onUpdateWebhook?: (
    project: MerchantProject,
    input: { webhookUrl?: string; regenerateSecret?: boolean }
  ) => Promise<void>;
  onUpdateDeviceIds?: (
    project: MerchantProject,
    deviceIds: string[]
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

function formatProjectStatus(status: ProjectStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'active':
      return { label: 'Active', className: 'text-emerald-700 font-medium' };
    case 'pending_approval':
      return {
        label: 'Pending Master Approval',
        className: 'text-amber-700 font-semibold',
      };
    case 'rejected':
      return { label: 'Rejected', className: 'text-rose-700 font-semibold' };
    default:
      return { label: 'Paused', className: 'text-slate-600 font-medium' };
  }
}

export function ProjectsView({
  projects,
  activeProjectId,
  isMaster = false,
  revealedSecret,
  onDismissRevealedSecret,
  onSelectProject,
  onOpenNewProject,
  onRotateKeys,
  onToggleStatus,
  onApproveProject,
  onRejectProject,
  onClaimSecret,
  onUpdateWebhook,
  onUpdateDeviceIds,
  onDeleteProject,
}: ProjectsViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingWebhookId, setEditingWebhookId] = useState<string | null>(null);
  const [webhookInput, setWebhookInput] = useState('');
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [editingDevicesId, setEditingDevicesId] = useState<string | null>(null);
  const [devicesInput, setDevicesInput] = useState('');
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const apiBaseUrl = useGatewayApiBaseUrl();

  const pendingProjects = projects.filter((p) => p.status === 'pending_approval');
  const validRevealedSecret =
    revealedSecret &&
    typeof revealedSecret.secretKey === 'string' &&
    revealedSecret.secretKey.startsWith('BG-SECK_')
      ? revealedSecret
      : null;
  const revealedProject = validRevealedSecret
    ? projects.find((p) => p.id === validRevealedSecret.projectId) || null
    : null;

  const copyValue = async (id: string, val: string | null | undefined) => {
    const ok = await copyTextSafely(val);
    if (ok) {
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Projects & API Keys
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Isolate websites, mobile apps, and stores with independent Telebirr numbers and API credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewProject}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>

      {/* Pending Master Approval Queue Summary */}
      {pendingProjects.length > 0 && (
        <div
          role="region"
          aria-label="Pending Master User approvals"
          className="bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <Clock className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-amber-950">
                {pendingProjects.length} project{pendingProjects.length === 1 ? '' : 's'} awaiting Master User (Amanueal_G) approval
              </p>
              <p className="text-xs text-amber-900 mt-0.5">
                {isMaster
                  ? 'Review operator-submitted projects below and click Approve & Activate to unlock their API keys and Telebirr SMS verification.'
                  : 'API keys, payment links, and Android pairing codes unlock automatically once Amanueal_G approves your submission.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="p-3 text-xs font-medium text-rose-700 bg-rose-50/75 backdrop-blur-md border border-rose-200/80 rounded-lg flex items-center justify-between gap-4"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-800 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* One-time Secret Key Reveal Banner */}
      {validRevealedSecret && (
        <div
          role="region"
          aria-label="Newly generated secret API key"
          className="bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4">
            <div>
              <h2 className="text-sm font-semibold text-emerald-950">
                Save your Secret API Key now
              </h2>
              <p className="text-xs text-emerald-900 mt-1">
                For security, BirrGate stores only a SHA-256 hash and masked prefix. You will not be able to view the full secret key again after closing this notice.
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissRevealedSecret}
              className="min-h-[36px] self-start text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap"
            >
              I saved it
            </button>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/75 border border-emerald-200/80 rounded-lg px-3.5 sm:px-4 py-2.5">
            <code className="text-xs font-mono text-slate-900 break-all">
              {validRevealedSecret.secretKey}
            </code>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void copyValue('revealed-secret', validRevealedSecret.secretKey)
                }
                className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
              >
                {copiedKey === 'revealed-secret' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Key
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const envBlock = [
                    `BG_SECRET_KEY=${validRevealedSecret.secretKey}`,
                    `BG_API_BASE=${apiBaseUrl}`,
                    `BIRR_GATE_INIT_PATH=/api/v1/transaction/initialize`,
                    `BIRR_GATE_VERIFY_PATH=/api/v1/transaction/verify`,
                    ...(revealedProject?.webhookSecret
                      ? [`BG_WEBHOOK_SECRET=${revealedProject.webhookSecret}`]
                      : []),
                  ].join('\n');
                  void copyValue('revealed-env', envBlock);
                }}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-100 hover:bg-emerald-200 rounded-md whitespace-nowrap"
              >
                {copiedKey === 'revealed-env' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied .env
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy .env Block
                  </>
                )}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            <div className="bg-white/80 border border-emerald-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono font-semibold text-emerald-950">BG_API_BASE: </span>
                <code className="font-mono text-slate-800 break-all">{apiBaseUrl}</code>
              </div>
              <button
                type="button"
                onClick={() => void copyValue('banner-api-base', apiBaseUrl)}
                className="text-emerald-800 hover:underline shrink-0"
              >
                {copiedKey === 'banner-api-base' ? 'Copied' : 'Copy'}
              </button>
            </div>
            {revealedProject?.webhookSecret && (
              <div className="bg-white/80 border border-emerald-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-emerald-950">BG_WEBHOOK_SECRET: </span>
                  <code className="font-mono text-slate-800 break-all">
                    {revealedProject.webhookSecret}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void copyValue('banner-wh-sec', revealedProject.webhookSecret!)
                  }
                  className="text-emerald-800 hover:underline shrink-0"
                >
                  {copiedKey === 'banner-wh-sec' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="glass-surface rounded-xl p-10 text-center space-y-3">
          <KeyRound className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">
            No projects created yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Create a project for each storefront, SaaS app, or mobile client you want to connect to Telebirr.
          </p>
          <button
            type="button"
            onClick={onOpenNewProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create Project
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {projects.map((proj) => {
            const isActive = proj.id === activeProjectId;
            const isPending = proj.status === 'pending_approval';
            const isRejected = proj.status === 'rejected';
            const isLocked = isPending || isRejected;
            const statusInfo = formatProjectStatus(proj.status);

            return (
              <article
                key={proj.id}
                className={`glass-surface rounded-xl p-6 transition-colors ${
                  isPending
                    ? 'border-amber-300'
                    : isRejected
                      ? 'border-rose-200'
                      : isActive
                        ? 'border-emerald-600'
                        : 'border-white/75'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-300/55">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{proj.environment === 'live' ? 'Live Production' : 'Test Sandbox'}</span>
                      <span aria-hidden="true">·</span>
                      <span className={statusInfo.className}>{statusInfo.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{proj.id}</span>
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 mt-1">
                      {proj.name}
                    </h2>
                    {proj.createdByUsername && (
                      <p className="text-xs text-slate-500 mt-0.5">
                        Created by {proj.createdByName || proj.createdByUsername}{' '}
                        (<span className="font-mono">@{proj.createdByUsername}</span>)
                        {proj.approvedBy ? ` · Approved by @${proj.approvedBy}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isLocked ? (
                      isMaster ? (
                        <>
                          {onApproveProject && (
                            <button
                              type="button"
                              disabled={busyId === proj.id}
                              onClick={async () => {
                                setBusyId(proj.id);
                                try {
                                  await onApproveProject(proj);
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve &amp; Activate
                            </button>
                          )}
                          {isPending && onRejectProject && (
                            <button
                              type="button"
                              disabled={busyId === proj.id}
                              onClick={async () => {
                                setBusyId(proj.id);
                                try {
                                  await onRejectProject(proj);
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-lg whitespace-nowrap">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {isRejected
                            ? 'Rejected by Master User'
                            : 'Awaiting Master User (Amanueal_G) approval'}
                        </span>
                      )
                    ) : (
                      <>
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => onSelectProject(proj.id)}
                            className="px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap"
                          >
                            Set Active
                          </button>
                        )}
                        {proj.status === 'active' &&
                          proj.secretRevealAvailable &&
                          onClaimSecret && (
                            <button
                              type="button"
                              disabled={busyId === proj.id}
                              onClick={async () => {
                                setBusyId(proj.id);
                                setActionError(null);
                                try {
                                  await onClaimSecret(proj);
                                } catch (err) {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to reveal secret key.'
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              Reveal One-Time Secret Key
                            </button>
                          )}
                        {isMaster ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === proj.id}
                              onClick={async () => {
                                setBusyId(proj.id);
                                setActionError(null);
                                try {
                                  await onRotateKeys(proj);
                                } catch (err) {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to rotate keys.'
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Rotate Keys
                            </button>
                            <button
                              type="button"
                              disabled={busyId === proj.id}
                              onClick={async () => {
                                setBusyId(proj.id);
                                setActionError(null);
                                try {
                                  await onToggleStatus(proj);
                                } catch (err) {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to update project status.'
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
                            >
                              {proj.status === 'active' ? (
                                <>
                                  <PauseCircle className="w-3.5 h-3.5" />
                                  Pause
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  Activate
                                </>
                              )}
                            </button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 glass-subtle rounded-lg whitespace-nowrap">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                            Master (Amanueal_G) permission required to activate or rotate keys
                          </span>
                        )}
                      </>
                    )}

                    {(isMaster || isLocked) &&
                      (confirmDeleteId === proj.id ? (
                        <button
                          type="button"
                          disabled={busyId === proj.id}
                          onClick={async () => {
                            setBusyId(proj.id);
                            setActionError(null);
                            try {
                              await onDeleteProject(proj.id);
                              setConfirmDeleteId(null);
                            } catch (err) {
                              setActionError(
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to delete project.'
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Confirm {isLocked && !isMaster ? 'Withdraw' : 'Delete'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ${proj.name}`}
                          onClick={() => setConfirmDeleteId(proj.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>

                {isRejected && proj.rejectionReason && (
                  <div className="mt-4 p-3 text-xs text-rose-800 bg-rose-50/75 backdrop-blur-md border border-rose-200/80 rounded-lg">
                    <span className="font-semibold">Rejection reason:</span> {proj.rejectionReason}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-5 text-sm">
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Public Key</p>
                    {isLocked ? (
                      <code className="text-xs font-mono text-amber-800">
                        {isRejected ? 'Locked (Rejected)' : 'Pending Master approval'}
                      </code>
                    ) : (
                      <div className="flex items-center gap-2">
                        <code className="text-xs font-mono text-slate-800 truncate">
                          {proj.publicKey}
                        </code>
                        <button
                          type="button"
                          aria-label={`Copy public key for ${proj.name}`}
                          onClick={() => void copyValue(`${proj.id}-pub`, proj.publicKey)}
                          className="p-1 text-slate-400 hover:text-slate-900 shrink-0"
                        >
                          {copiedKey === `${proj.id}-pub` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="text-xs text-slate-500 mb-1">Secret Key (BG_SECRET_KEY)</p>
                    {isLocked ? (
                      <code className="text-xs font-mono text-amber-800">
                        {isRejected ? 'Locked (Rejected)' : 'Pending Master approval'}
                      </code>
                    ) : proj.secretRevealAvailable && onClaimSecret ? (
                      <button
                        type="button"
                        disabled={busyId === proj.id}
                        onClick={async () => {
                          setBusyId(proj.id);
                          setActionError(null);
                          try {
                            await onClaimSecret(proj);
                          } catch (err) {
                            setActionError(
                              err instanceof Error
                                ? err.message
                                : 'Unable to reveal secret key.'
                            );
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Reveal &amp; Copy Secret Key
                      </button>
                    ) : (
                      <code className="text-xs font-mono text-slate-700">
                        {proj.secretKeyPrefix}
                      </code>
                    )}
                  </div>

                  <div>
                    <p className="text-xs text-slate-500 mb-1">Telebirr Receiver</p>
                    <p className="text-xs font-mono font-medium text-slate-900">
                      {proj.telebirrNumber}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {proj.telebirrAccountName}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500 mb-1">Android Pairing Code</p>
                    {isLocked ? (
                      <code className="text-xs font-mono text-amber-800">
                        {isRejected ? 'Locked (Rejected)' : 'Pending Master approval'}
                      </code>
                    ) : (
                      <div className="flex items-center gap-2">
                        <code className="text-xs font-mono text-slate-800 truncate">
                          {proj.androidPairingCode}
                        </code>
                        <button
                          type="button"
                          aria-label={`Copy Android pairing code for ${proj.name}`}
                          onClick={() =>
                            void copyValue(`${proj.id}-andr`, proj.androidPairingCode)
                          }
                          className="p-1 text-slate-400 hover:text-slate-900 shrink-0"
                        >
                          {copiedKey === `${proj.id}-andr` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {!isLocked && (
                  <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                    <div className="lg:col-span-4">
                      <p className="text-slate-500 mb-1">API Base URL (BG_API_BASE)</p>
                      <div className="flex items-center gap-2">
                        <code className="font-mono text-slate-800 truncate">
                          {apiBaseUrl}
                        </code>
                        <button
                          type="button"
                          aria-label={`Copy BG_API_BASE for ${proj.name}`}
                          onClick={() => void copyValue(`${proj.id}-base`, apiBaseUrl)}
                          className="p-1 text-slate-400 hover:text-slate-900 shrink-0"
                        >
                          {copiedKey === `${proj.id}-base` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="lg:col-span-4">
                      <p className="text-slate-500 mb-1">Webhook Secret (BG_WEBHOOK_SECRET)</p>
                      <div className="flex items-center gap-2">
                        <code className="font-mono text-slate-800 truncate">
                          {proj.webhookSecret ||
                            (isMaster
                              ? 'Auto-generated'
                              : 'Restricted to owner / Master')}
                        </code>
                        {proj.webhookSecret && (
                          <button
                            type="button"
                            aria-label={`Copy webhook secret for ${proj.name}`}
                            onClick={() =>
                              void copyValue(`${proj.id}-whsec`, proj.webhookSecret!)
                            }
                            className="p-1 text-slate-400 hover:text-slate-900 shrink-0"
                          >
                            {copiedKey === `${proj.id}-whsec` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {onUpdateWebhook && (
                          <button
                            type="button"
                            disabled={busyId === proj.id}
                            onClick={async () => {
                              setBusyId(proj.id);
                              try {
                                await onUpdateWebhook(proj, { regenerateSecret: true });
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="text-[11px] font-medium text-slate-600 hover:text-slate-900 shrink-0"
                          >
                            Rotate
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-4">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-slate-500 inline-flex items-center gap-1">
                          <Webhook className="w-3 h-3" />
                          Webhook Endpoint
                        </span>
                        {onUpdateWebhook && editingWebhookId !== proj.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWebhookId(proj.id);
                              setWebhookInput(proj.webhookUrl || '');
                              setWebhookError(null);
                            }}
                            className="text-[11px] font-medium text-emerald-700 hover:underline"
                          >
                            {proj.webhookUrl ? 'Edit URL' : 'Register URL'}
                          </button>
                        )}
                      </div>
                      {editingWebhookId === proj.id && onUpdateWebhook ? (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-1.5">
                            <input
                              type="url"
                              value={webhookInput}
                              onChange={(e) => setWebhookInput(e.target.value)}
                              placeholder="https://your-app.com/api/payments/webhook"
                              className="flex-1 min-w-0 min-h-[40px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 text-xs font-mono glass-input rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busyId === proj.id}
                                onClick={async () => {
                                  setBusyId(proj.id);
                                  setWebhookError(null);
                                  try {
                                    await onUpdateWebhook(proj, {
                                      webhookUrl: webhookInput.trim(),
                                    });
                                    setEditingWebhookId(null);
                                  } catch (err) {
                                    setWebhookError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Invalid webhook URL.'
                                    );
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md shrink-0"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingWebhookId(null);
                                  setWebhookError(null);
                                }}
                                className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-3 sm:px-2 py-1.5 sm:py-1 text-xs text-slate-600 glass-btn sm:bg-transparent sm:border-transparent sm:shadow-none hover:bg-white/60 rounded-md shrink-0"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                          {webhookError && (
                            <p className="text-[11px] text-rose-700">{webhookError}</p>
                          )}
                        </div>
                      ) : (
                        <p className="font-mono text-slate-700 truncate">
                          {proj.webhookUrl || 'Not registered (optional)'}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {isPending &&
                  proj.allowedDeviceIds &&
                  proj.allowedDeviceIds.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-slate-100 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Smartphone className="w-3 h-3" />
                        Requested Android Device IDs:
                      </span>
                      <code className="font-mono text-slate-800 break-all">
                        {proj.allowedDeviceIds.join(', ')}
                      </code>
                    </div>
                  )}

                {!isLocked && (
                  <div className="mt-4 pt-4 border-t border-slate-100 text-xs">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <Smartphone className="w-3 h-3" />
                        Authorized Android Device IDs
                      </span>
                      {onUpdateDeviceIds && editingDevicesId !== proj.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDevicesId(proj.id);
                            setDevicesInput(
                              (proj.allowedDeviceIds || []).join(', ')
                            );
                            setDevicesError(null);
                          }}
                          className="text-[11px] font-medium text-emerald-700 hover:underline whitespace-nowrap"
                        >
                          {proj.allowedDeviceIds &&
                          proj.allowedDeviceIds.length > 0
                            ? 'Edit Devices'
                            : 'Add Device ID'}
                        </button>
                      )}
                    </div>
                    {editingDevicesId === proj.id && onUpdateDeviceIds ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                          <input
                            type="text"
                            aria-label={`Authorized Android Device IDs for ${proj.name}`}
                            value={devicesInput}
                            onChange={(e) => setDevicesInput(e.target.value)}
                            placeholder="bg-dev-9f4a2c18, android-id-7b3e1d"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono glass-input rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === proj.id}
                              onClick={async () => {
                                setBusyId(proj.id);
                                setDevicesError(null);
                                try {
                                  const parsed = devicesInput
                                    .split(/[\n,]+/)
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                  await onUpdateDeviceIds(proj, parsed);
                                  setEditingDevicesId(null);
                                } catch (err) {
                                  setDevicesError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to update Android Device IDs.'
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-md shrink-0"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDevicesId(null);
                                setDevicesError(null);
                              }}
                              className="px-2 py-1.5 text-xs text-slate-600 hover:bg-white/60 rounded-md shrink-0"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Unique 8–80 char IDs used when the APK authenticates with X-Android-Device-ID or device_id without a pairing code. Avoid generic phone models. Leave blank to clear.
                        </p>
                        {devicesError && (
                          <p role="alert" className="text-[11px] text-rose-700">
                            {devicesError}
                          </p>
                        )}
                      </div>
                    ) : proj.allowedDeviceIds &&
                      proj.allowedDeviceIds.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {proj.allowedDeviceIds.map((devId, idx) => (
                          <React.Fragment key={devId}>
                            {idx > 0 && (
                              <span
                                className="text-slate-300"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 min-w-0">
                              <code className="font-mono text-slate-800 break-all">
                                {devId}
                              </code>
                              <button
                                type="button"
                                aria-label={`Copy device ID ${devId} for ${proj.name}`}
                                onClick={() =>
                                  void copyValue(
                                    `${proj.id}-dev-${idx}`,
                                    devId
                                  )
                                }
                                className="p-0.5 text-slate-400 hover:text-slate-900 shrink-0"
                              >
                                {copiedKey === `${proj.id}-dev-${idx}` ? (
                                  <Check className="w-3 h-3 text-emerald-700" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    ) : (
                      <p className="text-slate-500">
                        None configured (use pairing code or secret key)
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
