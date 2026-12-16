'use client';

import React, { useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { MerchantProject } from '@/lib/types';

interface ProjectsViewProps {
  projects: MerchantProject[];
  activeProjectId: string;
  revealedSecret: { projectId: string; secretKey: string } | null;
  onDismissRevealedSecret: () => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onRotateKeys: (project: MerchantProject) => Promise<void>;
  onToggleStatus: (project: MerchantProject) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

export function ProjectsView({
  projects,
  activeProjectId,
  revealedSecret,
  onDismissRevealedSecret,
  onSelectProject,
  onOpenNewProject,
  onRotateKeys,
  onToggleStatus,
  onDeleteProject,
}: ProjectsViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const copyValue = (id: string, val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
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

      {/* One-time Secret Key Reveal Banner */}
      {revealedSecret && (
        <div
          role="region"
          aria-label="Newly generated secret API key"
          className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-4">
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
              className="text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap"
            >
              I saved it
            </button>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-emerald-200 rounded-lg px-4 py-2.5">
            <code className="text-xs font-mono text-slate-900 break-all">
              {revealedSecret.secretKey}
            </code>
            <button
              type="button"
              onClick={() => copyValue('revealed-secret', revealedSecret.secretKey)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md shrink-0 whitespace-nowrap"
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
          </div>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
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
            return (
              <article
                key={proj.id}
                className={`bg-white border rounded-xl p-6 transition-colors ${
                  isActive ? 'border-emerald-600' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{proj.environment === 'live' ? 'Live Production' : 'Test Sandbox'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{proj.status === 'active' ? 'Active' : 'Paused'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{proj.id}</span>
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 mt-1">
                      {proj.name}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onSelectProject(proj.id)}
                        className="px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Set Active
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === proj.id}
                      onClick={async () => {
                        setBusyId(proj.id);
                        try {
                          await onRotateKeys(proj);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Rotate Keys
                    </button>
                    <button
                      type="button"
                      disabled={busyId === proj.id}
                      onClick={async () => {
                        setBusyId(proj.id);
                        try {
                          await onToggleStatus(proj);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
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
                    {confirmDeleteId === proj.id ? (
                      <button
                        type="button"
                        disabled={busyId === proj.id}
                        onClick={async () => {
                          setBusyId(proj.id);
                          try {
                            await onDeleteProject(proj.id);
                            setConfirmDeleteId(null);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Confirm Delete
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
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-5 text-sm">
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Public Key</p>
                    <div className="flex items-center gap-2">
                      <code className="text-xs font-mono text-slate-800 truncate">
                        {proj.publicKey}
                      </code>
                      <button
                        type="button"
                        aria-label={`Copy public key for ${proj.name}`}
                        onClick={() => copyValue(`${proj.id}-pub`, proj.publicKey)}
                        className="p-1 text-slate-400 hover:text-slate-900 shrink-0"
                      >
                        {copiedKey === `${proj.id}-pub` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500 mb-1">Secret Key (Masked)</p>
                    <code className="text-xs font-mono text-slate-700">
                      {proj.secretKeyPrefix}
                    </code>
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
                    <div className="flex items-center gap-2">
                      <code className="text-xs font-mono text-slate-800 truncate">
                        {proj.androidPairingCode}
                      </code>
                      <button
                        type="button"
                        aria-label={`Copy Android pairing code for ${proj.name}`}
                        onClick={() => copyValue(`${proj.id}-andr`, proj.androidPairingCode)}
                        className="p-1 text-slate-400 hover:text-slate-900 shrink-0"
                      >
                        {copiedKey === `${proj.id}-andr` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
