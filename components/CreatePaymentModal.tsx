'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { MerchantProject } from '@/lib/types';

interface CreatePaymentModalProps {
  open: boolean;
  projects: MerchantProject[];
  activeProjectId: string;
  onClose: () => void;
  onCreate: (input: {
    projectId: string;
    amount: number;
    customerName: string;
    customerEmail?: string;
    description?: string;
  }) => Promise<void>;
}

export function CreatePaymentModal({
  open,
  projects,
  activeProjectId,
  onClose,
  onCreate,
}: CreatePaymentModalProps) {
  const preferredDefaultId =
    projects.find((p) => p.id === activeProjectId && p.status === 'active')?.id ||
    projects.find((p) => p.status === 'active')?.id ||
    activeProjectId ||
    projects[0]?.id ||
    '';
  const [projectId, setProjectId] = useState(preferredDefaultId);
  const [amount, setAmount] = useState('1250');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [description, setDescription] = useState('');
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

  const selectedId =
    projects.some((p) => p.id === projectId)
      ? projectId
      : preferredDefaultId;
  const selectedProject = projects.find((p) => p.id === selectedId) || null;
  const isSelectedActive = selectedProject?.status === 'active';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedProject) {
      setError('Create a project first before initializing a payment.');
      return;
    }
    if (selectedProject.status === 'pending_approval') {
      setError('This project is awaiting Master User (Amanueal_G) approval.');
      return;
    }
    if (selectedProject.status !== 'active') {
      setError('Select an active project before creating a payment link.');
      return;
    }

    const parsedAmount = Number.parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10_000_000) {
      setError('Enter a valid ETB amount greater than 0.');
      return;
    }
    if (customerName.trim().length < 1) {
      setError('Customer name is required.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        projectId: selectedId,
        amount: parsedAmount,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim() || undefined,
        description: description.trim() || undefined,
      });
      setCustomerName('');
      setCustomerEmail('');
      setDescription('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create payment link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-payment-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md my-auto bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="create-payment-title" className="text-base font-semibold text-slate-900">
              Create Telebirr Payment Link
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generates a hosted checkout URL in ETB for Telebirr payment.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create payment link dialog"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="pay-project" className="block text-xs font-medium text-slate-700 mb-1.5">
              Project
            </label>
            <select
              id="pay-project"
              value={selectedId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            >
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.name} ({proj.environment.toUpperCase()} · {proj.telebirrNumber}
                  {proj.status === 'pending_approval'
                    ? ' · Pending Approval'
                    : proj.status === 'rejected'
                      ? ' · Rejected'
                      : proj.status === 'paused'
                        ? ' · Paused'
                        : ''}
                  )
                </option>
              ))}
            </select>
            {selectedProject && !isSelectedActive && (
              <p className="mt-2 p-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                {selectedProject.status === 'pending_approval'
                  ? 'Awaiting Master User (Amanueal_G) approval before payment links can be created.'
                  : selectedProject.status === 'rejected'
                    ? 'This project was rejected by the Master Administrator.'
                    : 'This project is paused. Activate it in Projects & Keys first.'}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="pay-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
              Amount (ETB)
            </label>
            <input
              id="pay-amount"
              type="number"
              step="0.01"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="pay-customer" className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Name
            </label>
            <input
              id="pay-customer"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Abebe Bikila"
              required
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="pay-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Email (optional)
            </label>
            <input
              id="pay-email"
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="customer@example.et"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="pay-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
              Order Description (optional)
            </label>
            <input
              id="pay-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Order #1024 — Monthly Subscription"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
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
              disabled={submitting || !isSelectedActive}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting ? 'Creating Link...' : 'Create Payment Link'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
