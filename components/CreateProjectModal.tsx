'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { isValidEthiopianPhone } from '@/lib/api-keys';
import type { GatewayEnvironment } from '@/lib/types';

interface CreateProjectModalProps {
  open: boolean;
  isMaster?: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    environment: GatewayEnvironment;
    telebirrNumber: string;
    telebirrAccountName: string;
    webhookUrl?: string;
    returnUrl?: string;
    allowedDeviceIds?: string[];
  }) => Promise<void>;
}

export function CreateProjectModal({
  open,
  isMaster = false,
  onClose,
  onCreate,
}: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [environment, setEnvironment] = useState<GatewayEnvironment>('test');
  const [telebirrNumber, setTelebirrNumber] = useState('');
  const [telebirrAccountName, setTelebirrAccountName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [returnUrl, setReturnUrl] = useState('');
  const [allowedDevicesInput, setAllowedDevicesInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Project name must be at least 2 characters.');
      return;
    }
    if (!isValidEthiopianPhone(telebirrNumber)) {
      setError('Enter a valid Ethiopian Telebirr number (e.g. 0911223344 or +251911223344).');
      return;
    }
    if (telebirrAccountName.trim().length < 2) {
      setError('Enter the Telebirr receiver account name shown to customers.');
      return;
    }

    const parsedDevices = allowedDevicesInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        environment,
        telebirrNumber: telebirrNumber.trim(),
        telebirrAccountName: telebirrAccountName.trim(),
        webhookUrl: webhookUrl.trim() || undefined,
        returnUrl: returnUrl.trim() || undefined,
        allowedDeviceIds: parsedDevices.length > 0 ? parsedDevices : undefined,
      });
      setName('');
      setTelebirrNumber('');
      setTelebirrAccountName('');
      setWebhookUrl('');
      setReturnUrl('');
      setAllowedDevicesInput('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg my-auto bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="create-project-title" className="text-base font-semibold text-slate-900">
              Create Integration Project
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isMaster
                ? 'Generates dedicated Public, Secret, and Android Pairing keys for Telebirr.'
                : 'Submits project details for Master User (Amanueal_G) approval before keys activate.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create project dialog"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!isMaster && (
            <div className="p-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg leading-relaxed">
              Projects created by Operators or Admins start in{' '}
              <span className="font-semibold">Pending Master Approval</span>. API keys, payment links, and Android SMS pairing activate once the Master User (<code className="font-mono">Amanueal_G</code>) approves the project.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="proj-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Name
            </label>
            <input
              id="proj-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Addis Coffee Shop"
              required
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Key Environment
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setEnvironment('test')}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  environment === 'test'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Test Sandbox (BG-SECK_TEST)
              </button>
              <button
                type="button"
                onClick={() => setEnvironment('live')}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  environment === 'live'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live Production (BG-SECK_LIVE)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="proj-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Telebirr Receiver Phone
              </label>
              <input
                id="proj-phone"
                type="tel"
                value={telebirrNumber}
                onChange={(e) => setTelebirrNumber(e.target.value)}
                placeholder="0911223344"
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="proj-acc-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Telebirr Account Name
              </label>
              <input
                id="proj-acc-name"
                type="text"
                value={telebirrAccountName}
                onChange={(e) => setTelebirrAccountName(e.target.value)}
                placeholder="Addis Coffee PLC"
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="proj-webhook" className="block text-xs font-medium text-slate-700 mb-1.5">
              Webhook URL (optional)
            </label>
            <input
              id="proj-webhook"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://yourapp.et/api/webhooks/birrgate"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="proj-return" className="block text-xs font-medium text-slate-700 mb-1.5">
              Return URL after checkout (optional)
            </label>
            <input
              id="proj-return"
              type="url"
              value={returnUrl}
              onChange={(e) => setReturnUrl(e.target.value)}
              placeholder="https://yourapp.et/orders/success"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="proj-devices" className="block text-xs font-medium text-slate-700 mb-1.5">
              Allowed Android Device IDs (optional)
            </label>
            <input
              id="proj-devices"
              type="text"
              value={allowedDevicesInput}
              onChange={(e) => setAllowedDevicesInput(e.target.value)}
              placeholder="e.g. bg-dev-9f4a2c18, android-id-7b3e1d"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
              Comma-separated unique IDs (8–80 chars) from your SMS verifier APK. Do not use generic phone models like Pixel or Samsung.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting
                ? isMaster
                  ? 'Generating Keys...'
                  : 'Submitting Project...'
                : isMaster
                  ? 'Create Project & Keys'
                  : 'Submit for Master Approval'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
