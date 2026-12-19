'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Webhook,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { PWAInstallButton } from './PWAInstallButton';
import { copyTextSafely } from '@/lib/clipboard';
import { useGatewayApiBaseUrl } from '@/hooks/useGatewayApiBaseUrl';
import { RECEIPT_DISCLAIMER } from '@/lib/receipts';
import type {
  AuthUser,
  GatewayOrganizationSettings,
  UserRole,
} from '@/lib/types';

function GatewaySettingsSection({
  isMaster,
  userOrganization,
  settings,
  authFetch,
  onSettingsUpdated,
}: {
  isMaster: boolean;
  userOrganization: string;
  settings: GatewayOrganizationSettings | null;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onSettingsUpdated: (nextSettings: GatewayOrganizationSettings) => void;
}) {
  const [orgName, setOrgName] = useState(
    settings?.organizationName || userOrganization || 'Nexgrid Digital Systems'
  );
  const [defaultReturnUrl, setDefaultReturnUrl] = useState(
    settings?.defaultReturnUrl || ''
  );
  const [defaultWebhookUrl, setDefaultWebhookUrl] = useState(
    settings?.defaultWebhookUrl || ''
  );
  const [autoIssueReceipt, setAutoIssueReceipt] = useState(
    settings?.autoIssueReceiptOnSmsMatch ?? true
  );
  const [strictAmountMatch, setStrictAmountMatch] = useState(
    settings?.strictAmountMatch ?? true
  );
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [regeneratingSecret, setRegeneratingSecret] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const apiBaseUrl = useGatewayApiBaseUrl();
  const [settingsFeedback, setSettingsFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const copyEnvValue = async (id: string, val: string | null | undefined) => {
    const ok = await copyTextSafely(val);
    if (ok) {
      setCopiedField(id);
      window.setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const handleRegenerateWebhookSecret = async () => {
    if (!isMaster) return;
    setSettingsFeedback(null);
    setRegeneratingSecret(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regenerateWebhookSecret: true }),
      });
      const data = (await res.json()) as {
        settings?: GatewayOrganizationSettings;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        setSettingsFeedback({
          type: 'error',
          message: data.error || 'Could not regenerate webhook secret.',
        });
        return;
      }
      onSettingsUpdated(data.settings);
      setSettingsFeedback({
        type: 'success',
        message: 'Organization Webhook Secret regenerated.',
      });
    } finally {
      setRegeneratingSecret(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMaster) return;
    setSettingsFeedback(null);
    setSettingsSaving(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationName: orgName,
          defaultReturnUrl,
          defaultWebhookUrl,
          autoIssueReceiptOnSmsMatch: autoIssueReceipt,
          strictAmountMatch,
        }),
      });
      const data = (await res.json()) as {
        settings?: GatewayOrganizationSettings;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        setSettingsFeedback({
          type: 'error',
          message: data.error || 'Could not save gateway settings.',
        });
        return;
      }
      onSettingsUpdated(data.settings);
      setSettingsFeedback({
        type: 'success',
        message: 'Organization gateway settings saved.',
      });
    } finally {
      setSettingsSaving(false);
    }
  };

  return (
    <section
      aria-label="Gateway configuration"
      className="glass-surface rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-300/55">
        <div className="flex items-center gap-2.5">
          <Sliders className="w-4 h-4 text-emerald-700" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Organization & Telebirr Gateway Settings
            </h2>
            <p className="text-xs text-slate-500">
              Defaults applied across {orgName} · Currency locked to ETB.
            </p>
          </div>
        </div>
        {!isMaster && (
          <span className="text-xs font-medium text-slate-500">
            Read-only (Master User required to edit)
          </span>
        )}
      </div>

      <form onSubmit={handleSaveSettings} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="settings-org-name"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Organization Name
            </label>
            <input
              id="settings-org-name"
              type="text"
              disabled={!isMaster}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm glass-input rounded-lg disabled:bg-white/45 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="settings-return-url"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default Return URL
            </label>
            <input
              id="settings-return-url"
              type="url"
              disabled={!isMaster}
              placeholder="https://merchant.example/payment-complete"
              value={defaultReturnUrl}
              onChange={(e) => setDefaultReturnUrl(e.target.value)}
              className="w-full px-3.5 py-2 text-sm glass-input rounded-lg disabled:bg-white/45 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="settings-webhook-url"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default Webhook Endpoint
            </label>
            <input
              id="settings-webhook-url"
              type="url"
              disabled={!isMaster}
              placeholder="https://api.merchant.example/webhooks/birrgate"
              value={defaultWebhookUrl}
              onChange={(e) => setDefaultWebhookUrl(e.target.value)}
              className="w-full px-3.5 py-2 text-sm glass-input rounded-lg disabled:bg-white/45 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <label
            className={`flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg transition-colors ${
              isMaster ? 'cursor-pointer hover:bg-white/50' : 'cursor-default bg-white/35'
            }`}
          >
            <input
              type="checkbox"
              disabled={!isMaster}
              checked={autoIssueReceipt}
              onChange={(e) => setAutoIssueReceipt(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 disabled:opacity-60"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Auto-issue receipt on Telebirr SMS match
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Automatically mint an immutable receipt once the Android verifier confirms exact ETB settlement.
              </p>
            </div>
          </label>

          <label
            className={`flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg transition-colors ${
              isMaster ? 'cursor-pointer hover:bg-white/50' : 'cursor-default bg-white/35'
            }`}
          >
            <input
              type="checkbox"
              disabled={!isMaster}
              checked={strictAmountMatch}
              onChange={(e) => setStrictAmountMatch(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 disabled:opacity-60"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Strict ETB amount verification
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Flag any partial or mismatched Telebirr SMS transfer as amount_mismatch and withhold receipt issuance.
              </p>
            </div>
          </label>
        </div>

        {/* Settings -> Webhooks & Integration Env Credentials */}
        <div className="p-4 glass-subtle rounded-xl space-y-3">
          <div className="flex items-center gap-2">
            <Webhook className="w-4 h-4 text-emerald-700" />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Webhooks &amp; External App Environment Variables
              </p>
              <p className="text-[11px] text-slate-500">
                Use these values when connecting external apps (e.g. Chapa-compatible backends). Signed with HMAC-SHA256 in{' '}
                <code className="font-mono text-slate-700">Chapa-Signature</code> &amp;{' '}
                <code className="font-mono text-slate-700">x-chapa-signature</code>.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="glass-surface rounded-lg p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold font-mono text-slate-700">
                  BG_API_BASE
                </span>
                <button
                  type="button"
                  onClick={() => copyEnvValue('settings-api-base', apiBaseUrl)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                >
                  {copiedField === 'settings-api-base' ? (
                    <>
                      <Check className="w-3 h-3" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <code className="block text-xs font-mono text-slate-900 break-all">
                {apiBaseUrl}
              </code>
              <p className="text-[11px] text-slate-500">
                Base URL without <code className="font-mono">/transaction/initialize</code> at the end.
              </p>
            </div>

            <div className="glass-surface rounded-lg p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold font-mono text-slate-700">
                  BG_WEBHOOK_SECRET
                </span>
                <div className="flex items-center gap-2.5">
                  {settings?.defaultWebhookSecret && (
                    <button
                      type="button"
                      onClick={() =>
                        copyEnvValue(
                          'settings-wh-secret',
                          settings.defaultWebhookSecret!
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                    >
                      {copiedField === 'settings-wh-secret' ? (
                        <>
                          <Check className="w-3 h-3" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  )}
                  {isMaster && (
                    <button
                      type="button"
                      disabled={regeneratingSecret}
                      onClick={() => void handleRegenerateWebhookSecret()}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Regenerate
                    </button>
                  )}
                </div>
              </div>
              <code className="block text-xs font-mono text-slate-900 break-all">
                {settings?.defaultWebhookSecret ||
                  (isMaster
                    ? 'Generated automatically on save'
                    : 'Restricted to Master Administrator')}
              </code>
              <p className="text-[11px] text-slate-500">
                Per-project secrets &amp; <code className="font-mono">BG_SECRET_KEY</code> are in Projects &amp; Keys.
              </p>
            </div>
          </div>
        </div>

        <div className="p-3.5 bg-amber-50/75 backdrop-blur-md border border-amber-200/80 rounded-lg text-[11px] text-amber-950 space-y-1">
          <p className="font-semibold uppercase tracking-wider text-amber-900">
            Locked Receipt Disclaimer (Non-Editable)
          </p>
          <p>{RECEIPT_DISCLAIMER}</p>
        </div>

        {settingsFeedback && (
          <div
            role="status"
            className={`p-3 text-xs font-medium rounded-lg border ${
              settingsFeedback.type === 'success'
                ? 'bg-emerald-50/75 backdrop-blur-md border-emerald-200/80 text-emerald-900'
                : 'bg-rose-50/75 backdrop-blur-md border-rose-200/80 text-rose-800'
            }`}
          >
            {settingsFeedback.message}
          </div>
        )}

        {isMaster && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={settingsSaving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Check className="w-4 h-4" />
              {settingsSaving ? 'Saving...' : 'Save Gateway Settings'}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}

type ResetScope = 'gateway_settings' | 'workspace_data' | 'full_reset';

export function SettingsView({
  onWorkspaceReset,
}: {
  onWorkspaceReset?: () => void;
}) {
  const { user, settings, authFetch, updateToken, setSettings } = useAuth();
  const isMaster = user?.role === 'master' && user?.username === 'Amanueal_G';

  // Reset & Recovery state
  const [settingsResetVersion, setSettingsResetVersion] = useState(0);
  const [confirmResetScope, setConfirmResetScope] = useState<ResetScope | null>(null);
  const [resetBusyScope, setResetBusyScope] = useState<ResetScope | null>(null);
  const [resetFeedback, setResetFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Change own password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Master-only User Management state
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(isMaster);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newOrg, setNewOrg] = useState(
    settings?.organizationName || 'Nexgrid Digital Systems'
  );
  const [newRole, setNewRole] = useState<'operator' | 'admin'>('operator');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [userFeedback, setUserFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!isMaster) return;
    let cancelled = false;
    async function fetchUsers() {
      try {
        const res = await authFetch('/api/users');
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { users?: AuthUser[] };
        if (!cancelled) {
          setUsers(data.users ?? []);
        }
      } finally {
        if (!cancelled) {
          setLoadingUsers(false);
        }
      }
    }
    void fetchUsers();
    return () => {
      cancelled = true;
    };
  }, [isMaster, authFetch]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwFeedback(null);
    if (newPassword.length < 8) {
      setPwFeedback({
        type: 'error',
        message: 'New password must be at least 8 characters.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwFeedback({
        type: 'error',
        message: 'New password and confirmation do not match.',
      });
      return;
    }

    setPwSaving(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setPwFeedback({
          type: 'error',
          message: data.error || 'Could not update password.',
        });
        return;
      }
      updateToken(data.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwFeedback({
        type: 'success',
        message: 'Password updated and previous session tokens invalidated.',
      });
    } finally {
      setPwSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMaster) return;
    setUserFeedback(null);
    setCreatingUser(true);
    try {
      const res = await authFetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          username: newUsername,
          organization: newOrg,
          role: newRole,
          password: newUserPassword,
        }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setUserFeedback({
          type: 'error',
          message: data.error || 'Unable to create user.',
        });
        return;
      }
      setUsers((prev) => [...prev, data.user!]);
      setNewName('');
      setNewUsername('');
      setNewUserPassword('');
      setUserFeedback({
        type: 'success',
        message: `User "${data.user.username}" created for ${data.user.organization}.`,
      });
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserStatus = async (target: AuthUser) => {
    if (!isMaster || target.role === 'master') return;
    const nextStatus = target.status === 'active' ? 'disabled' : 'active';
    setBusyUserId(target.id);
    setUserFeedback(null);
    try {
      const res = await authFetch(`/api/users/${encodeURIComponent(target.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setUserFeedback({
          type: 'error',
          message: data.error || 'Failed to update user status.',
        });
        return;
      }
      setUsers((prev) => prev.map((u) => (u.id === target.id ? data.user! : u)));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (targetId: string) => {
    if (!isMaster) return;
    setBusyUserId(targetId);
    setUserFeedback(null);
    try {
      const res = await authFetch(`/api/users/${encodeURIComponent(targetId)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setUserFeedback({
          type: 'error',
          message: data.error || 'Failed to delete user.',
        });
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== targetId));
      setConfirmDeleteUserId(null);
      setUserFeedback({
        type: 'success',
        message: 'User account removed.',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleReset = async (scope: ResetScope) => {
    if (!isMaster) return;
    setResetBusyScope(scope);
    setResetFeedback(null);
    try {
      const res = await authFetch('/api/settings/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        scope?: ResetScope;
        settings?: GatewayOrganizationSettings;
        users?: AuthUser[];
        removedUsersCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setResetFeedback({
          type: 'error',
          message: data.error || 'Unable to complete reset.',
        });
        return;
      }

      if (data.settings) {
        setSettings(data.settings);
        setNewOrg(data.settings.organizationName);
        setSettingsResetVersion((v) => v + 1);
      }
      if (data.users) {
        setUsers(data.users);
      }
      if (scope === 'workspace_data' || scope === 'full_reset') {
        onWorkspaceReset?.();
      }

      setConfirmResetScope(null);
      if (scope === 'gateway_settings') {
        setResetFeedback({
          type: 'success',
          message:
            'Organization and Telebirr gateway settings restored to factory defaults.',
        });
      } else if (scope === 'workspace_data') {
        setResetFeedback({
          type: 'success',
          message:
            'All projects, transactions, SMS verification logs, webhook logs, and receipts have been cleared.',
        });
      } else {
        setResetFeedback({
          type: 'success',
          message: `Factory reset complete. Workspace cleared, settings restored, and ${data.removedUsersCount ?? 0} non-master account(s) removed.`,
        });
      }
    } finally {
      setResetBusyScope(null);
    }
  };

  const formatRoleLabel = (role: UserRole) => {
    if (role === 'master') return 'Master User';
    if (role === 'admin') return 'Administrator';
    return 'Operator';
  };

  if (!user) return null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Settings & Access Control
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your account credentials, gateway settlement policies, and authorized operator access.
        </p>
      </div>

      {/* Section 1: Account Profile & Password */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section
          aria-label="Account profile"
          className="lg:col-span-5 glass-surface rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-300/55">
            <Building2 className="w-4 h-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Signed-In Profile
            </h2>
          </div>

          <dl className="space-y-3.5 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Full Name</dt>
              <dd className="font-medium text-slate-900 text-right">{user.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Username</dt>
              <dd className="font-mono font-medium text-slate-900 text-right">
                {user.username}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Organization</dt>
              <dd className="font-medium text-slate-900 text-right">
                {user.organization}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Access Role</dt>
              <dd className="font-medium text-emerald-800 text-right">
                {formatRoleLabel(user.role)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Public Sign-Up</dt>
              <dd className="text-slate-700 text-right">Blocked</dd>
            </div>
          </dl>

          <div className="pt-4 border-t border-slate-300/55 text-xs text-slate-500 leading-relaxed">
            {isMaster
              ? 'You are signed in as the Master User. You have exclusive authority to create, suspend, or remove other user accounts and configure organization defaults.'
              : 'You are signed in with an operator/admin account provisioned by the Master User (Amanueal_G).'}
          </div>
        </section>

        <section
          aria-label="Change password"
          className="lg:col-span-7 glass-surface rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-300/55">
            <KeyRound className="w-4 h-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Update Password
            </h2>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label
                htmlFor="settings-current-pw"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Current Password
              </label>
              <input
                id="settings-current-pw"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="settings-new-pw"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  New Password (min 8 chars)
                </label>
                <input
                  id="settings-new-pw"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-confirm-pw"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Confirm New Password
                </label>
                <input
                  id="settings-confirm-pw"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {pwFeedback && (
              <div
                role="status"
                className={`p-3 text-xs font-medium rounded-lg border ${
                  pwFeedback.type === 'success'
                    ? 'bg-emerald-50/75 backdrop-blur-md border-emerald-200/80 text-emerald-900'
                    : 'bg-rose-50/75 backdrop-blur-md border-rose-200/80 text-rose-800'
                }`}
              >
                {pwFeedback.message}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pwSaving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                <Lock className="w-4 h-4" />
                {pwSaving ? 'Updating...' : 'Save Password'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Section 2: Organization & Gateway Configuration */}
      <GatewaySettingsSection
        key={settingsResetVersion}
        isMaster={isMaster}
        userOrganization={user.organization}
        settings={settings}
        authFetch={authFetch}
        onSettingsUpdated={setSettings}
      />

      {/* Section 3: Master-Only User Creation & Access Directory */}
      <section
        aria-label="User provisioning and directory"
        className="glass-surface rounded-xl p-6 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-300/55">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-emerald-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                User Provisioning & Access Directory
              </h2>
              <p className="text-xs text-slate-500">
                Public signup is blocked. Only Master User Amanueal_G can create or manage accounts.
              </p>
            </div>
          </div>
        </div>

        {!isMaster ? (
          <div className="p-5 glass-subtle rounded-lg text-xs text-slate-600 leading-relaxed">
            User creation and account management are restricted exclusively to the Master User (
            <span className="font-mono font-semibold text-slate-800">Amanueal_G</span>). Contact your Master Administrator to request new operator accounts or role updates.
          </div>
        ) : (
          <div className="space-y-6">
            {/* Create New User Form */}
            <form
              onSubmit={handleCreateUser}
              className="p-5 glass-subtle rounded-xl space-y-4"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <UserPlus className="w-4 h-4 text-emerald-700" />
                <span>Create New User Account</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="create-user-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="create-user-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Dawit Bekele"
                    className="w-full px-3 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="create-user-username"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="create-user-username"
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="e.g. dawit_b"
                    className="w-full px-3 py-2 text-sm font-mono glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="create-user-org"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Organization
                  </label>
                  <input
                    id="create-user-org"
                    type="text"
                    required
                    value={newOrg}
                    onChange={(e) => setNewOrg(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="create-user-role"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Role
                  </label>
                  <select
                    id="create-user-role"
                    value={newRole}
                    onChange={(e) =>
                      setNewRole(e.target.value === 'admin' ? 'admin' : 'operator')
                    }
                    className="w-full px-3 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="operator">Operator (Payments & Verifier)</option>
                    <option value="admin">Administrator (Projects & Keys)</option>
                  </select>
                </div>

                <div className="sm:col-span-2 lg:col-span-2">
                  <label
                    htmlFor="create-user-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Initial Password (min 8 chars)
                  </label>
                  <div className="relative">
                    <input
                      id="create-user-password"
                      type={showNewUserPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      placeholder="Set initial password"
                      className="w-full pl-3 pr-10 py-2 text-sm glass-input rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewUserPassword((v) => !v)}
                      aria-label={
                        showNewUserPassword ? 'Hide initial password' : 'Show initial password'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showNewUserPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {userFeedback && (
                <div
                  role="status"
                  className={`p-3 text-xs font-medium rounded-lg border ${
                    userFeedback.type === 'success'
                      ? 'bg-emerald-50/75 backdrop-blur-md border-emerald-200/80 text-emerald-900'
                      : 'bg-rose-50/75 backdrop-blur-md border-rose-200/80 text-rose-800'
                  }`}
                >
                  {userFeedback.message}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  {creatingUser ? 'Creating User...' : 'Create User'}
                </button>
              </div>
            </form>

            {/* User Directory Table / Mobile Cards */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              {loadingUsers ? (
                <p className="p-6 text-xs text-slate-500">Loading provisioned accounts...</p>
              ) : (
                <>
                  {/* Mobile stacked user cards */}
                  <div className="md:hidden divide-y divide-slate-300/55">
                    {users.map((u) => {
                      const isRowMaster = u.role === 'master';
                      return (
                        <div key={u.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {u.name}
                              </p>
                              <p className="text-xs font-mono text-slate-600 truncate mt-0.5">
                                {u.username}
                              </p>
                              <p className="text-xs text-slate-500 truncate mt-0.5">
                                {u.organization} · {formatRoleLabel(u.role)}
                              </p>
                            </div>
                            <span
                              className={`text-xs shrink-0 ${
                                u.status === 'active'
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-rose-700 font-medium'
                              }`}
                            >
                              {u.status === 'active' ? 'Active' : 'Disabled'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {isRowMaster ? (
                              <span className="text-xs text-slate-400">
                                Protected Master
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busyUserId === u.id}
                                  onClick={() => void handleToggleUserStatus(u)}
                                  className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-slate-700 glass-btn rounded-lg"
                                >
                                  {u.status === 'active' ? (
                                    <>
                                      <UserX className="w-3.5 h-3.5 text-amber-700" />
                                      Disable
                                    </>
                                  ) : (
                                    <>
                                      <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                                      Activate
                                    </>
                                  )}
                                </button>

                                {confirmDeleteUserId === u.id ? (
                                  <button
                                    type="button"
                                    disabled={busyUserId === u.id}
                                    onClick={() => void handleDeleteUser(u.id)}
                                    className="flex-1 min-h-[42px] px-3 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                                  >
                                    Confirm Remove
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Delete ${u.username}`}
                                    onClick={() => setConfirmDeleteUserId(u.id)}
                                    className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center text-slate-500 hover:text-rose-700 glass-subtle rounded-lg"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop user table */}
                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-300/55 bg-white/45 text-xs font-medium text-slate-500">
                        <th className="py-3 px-4">Name</th>
                        <th className="py-3 px-4">Username</th>
                        <th className="py-3 px-4">Organization</th>
                        <th className="py-3 px-4">Role</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-300/55 text-sm">
                      {users.map((u) => {
                        const isRowMaster = u.role === 'master';
                        return (
                          <tr key={u.id} className="hover:bg-white/50">
                            <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                              {u.name}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                              {u.username}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {u.organization}
                            </td>
                            <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                              {formatRoleLabel(u.role)}
                            </td>
                            <td className="py-3 px-4 text-xs whitespace-nowrap">
                              <span
                                className={
                                  u.status === 'active'
                                    ? 'text-emerald-700 font-medium'
                                    : 'text-rose-700 font-medium'
                                }
                              >
                                {u.status === 'active' ? 'Active' : 'Disabled'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                              {isRowMaster ? (
                                <span className="text-xs text-slate-400">
                                  Protected Master
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyUserId === u.id}
                                    onClick={() => void handleToggleUserStatus(u)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 glass-btn rounded-md"
                                  >
                                    {u.status === 'active' ? (
                                      <>
                                        <UserX className="w-3.5 h-3.5 text-amber-700" />
                                        Disable
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                                        Activate
                                      </>
                                    )}
                                  </button>

                                  {confirmDeleteUserId === u.id ? (
                                    <button
                                      type="button"
                                      disabled={busyUserId === u.id}
                                      onClick={() => void handleDeleteUser(u.id)}
                                      className="px-2.5 py-1 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-md"
                                    >
                                      Confirm Remove
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`Delete ${u.username}`}
                                      onClick={() => setConfirmDeleteUserId(u.id)}
                                      className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md hover:bg-rose-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section 3b: Mobile Companion & PWA */}
      <section
        aria-label="Mobile companion app and installation"
        className="glass-surface rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Smartphone className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Mobile Companion App &amp; PWA
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Launch the touch-first Telebirr collector &amp; SMS verifier on your phone, or install BirrGate directly to your home screen.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <Link
              href="/mobile"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-emerald-800 bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Open Mobile Companion</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </Link>
          </div>
        </div>
      </section>

      {/* Section 4: Reset & Recovery */}
      <section
        aria-label="Reset options"
        className="glass-surface rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-300/55">
          <div className="flex items-center gap-2.5">
            <RotateCcw className="w-4 h-4 text-rose-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Reset & Recovery
              </h2>
              <p className="text-xs text-slate-500">
                Restore default gateway preferences, wipe workspace ledger data, or reset the entire environment.
              </p>
            </div>
          </div>
          {!isMaster && (
            <span className="text-xs font-medium text-slate-500">
              Master User required
            </span>
          )}
        </div>

        {!isMaster ? (
          <div className="p-5 glass-subtle rounded-lg text-xs text-slate-600 leading-relaxed">
            System and workspace reset options are restricted exclusively to the Master User (
            <span className="font-mono font-semibold text-slate-800">Amanueal_G</span>).
          </div>
        ) : (
          <div className="space-y-4">
            {resetFeedback && (
              <div
                role="status"
                className={`p-3 text-xs font-medium rounded-lg border ${
                  resetFeedback.type === 'success'
                    ? 'bg-emerald-50/75 backdrop-blur-md border-emerald-200/80 text-emerald-900'
                    : 'bg-rose-50/75 backdrop-blur-md border-rose-200/80 text-rose-800'
                }`}
              >
                {resetFeedback.message}
              </div>
            )}

            <div className="divide-y divide-slate-300/55 border border-slate-200 rounded-xl">
              {/* 1. Reset Gateway Settings */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Reset Gateway Settings
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Restore Organization Name to Nexgrid Digital Systems, clear default URLs, and re-enable strict ETB verification & auto-receipts.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {confirmResetScope === 'gateway_settings' ? (
                    <>
                      <button
                        type="button"
                        disabled={resetBusyScope !== null}
                        onClick={() => setConfirmResetScope(null)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={resetBusyScope !== null}
                        onClick={() => void handleReset('gateway_settings')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900/80 hover:bg-slate-800/85 backdrop-blur-md border border-white/15 shadow-sm disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {resetBusyScope === 'gateway_settings'
                          ? 'Resetting...'
                          : 'Confirm Reset Defaults'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={resetBusyScope !== null}
                      onClick={() => setConfirmResetScope('gateway_settings')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Settings
                    </button>
                  )}
                </div>
              </div>

              {/* 2. Reset Workspace Data */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Reset Workspace Data
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Clear all merchant projects, API keys, payment links, transactions, SMS verifications, webhook logs, and receipts. User accounts remain intact.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {confirmResetScope === 'workspace_data' ? (
                    <>
                      <button
                        type="button"
                        disabled={resetBusyScope !== null}
                        onClick={() => setConfirmResetScope(null)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={resetBusyScope !== null}
                        onClick={() => void handleReset('workspace_data')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {resetBusyScope === 'workspace_data'
                          ? 'Clearing...'
                          : 'Confirm Clear Workspace'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={resetBusyScope !== null}
                      onClick={() => setConfirmResetScope('workspace_data')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear Workspace
                    </button>
                  )}
                </div>
              </div>

              {/* 3. Full Factory Reset */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-rose-50/40">
                <div>
                  <p className="text-sm font-medium text-rose-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                    Factory Reset Gateway
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Clear all workspace data, remove all provisioned non-master operator/admin accounts, and restore default gateway settings. Master User Amanueal_G stays active.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {confirmResetScope === 'full_reset' ? (
                    <>
                      <button
                        type="button"
                        disabled={resetBusyScope !== null}
                        onClick={() => setConfirmResetScope(null)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 glass-btn rounded-lg transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={resetBusyScope !== null}
                        onClick={() => void handleReset('full_reset')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {resetBusyScope === 'full_reset'
                          ? 'Resetting...'
                          : 'Confirm Factory Reset'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={resetBusyScope !== null}
                      onClick={() => setConfirmResetScope('full_reset')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Factory Reset
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
