'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { LegalFooter } from './LegalFooter';
import { EthiopiaBackdrop } from './EthiopiaBackdrop';

export function SignInScreen() {
  const { login, authError } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setLocalError('Enter both your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(cleanUser, password);
    } finally {
      setSubmitting(false);
    }
  };

  const errorMessage = localError || authError;

  return (
    <div className="relative isolate min-h-screen text-slate-100 flex flex-col justify-between px-4 sm:px-8 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:py-8">
      <EthiopiaBackdrop variant="auth" />
      <div className="max-w-md w-full mx-auto my-auto space-y-6">
        <div className="space-y-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors glass-text-shadow"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to home
          </Link>
          <Link href="/" className="flex items-center gap-3 group w-fit">
            <div className="w-11 h-11 rounded-xl overflow-hidden border border-white/80 bg-white/95 p-1.5 shrink-0 shadow-sm">
              <Image
                src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
                alt="BirrGate"
                width={44}
                height={44}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white leading-tight group-hover:text-emerald-200 transition-colors glass-text-shadow">
                BirrGate Console
              </h1>
              <p className="text-xs text-slate-200/90 glass-text-shadow">
                Nexgrid Digital Systems · Telebirr Payment Gateway
              </p>
            </div>
          </Link>
        </div>

        <div className="glass-dark-strong rounded-2xl p-5 sm:p-7 space-y-5 sm:space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight text-white">
              Sign in to continue
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Authentication is required to access merchant projects, Telebirr payment links, and verified receipts.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="signin-username"
                className="block text-xs font-medium text-slate-200 mb-1.5"
              >
                Username
              </label>
              <input
                id="signin-username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your username"
                className="w-full px-3.5 py-2.5 text-sm glass-dark-input rounded-lg text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 focus:border-emerald-400/70"
              />
            </div>

            <div>
              <label
                htmlFor="signin-password"
                className="block text-xs font-medium text-slate-200 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="signin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-3.5 pr-12 py-2.5 min-h-[46px] text-base sm:text-sm glass-dark-input rounded-lg text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 focus:border-emerald-400/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-300 hover:text-white rounded-md"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="p-3 text-xs font-medium text-rose-100 bg-rose-900/50 border border-rose-400/40 rounded-lg"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-600/95 hover:bg-emerald-500 border border-emerald-300/35 glass-cta-emerald disabled:opacity-60 rounded-lg transition-colors"
            >
              <Lock className="w-4 h-4" />
              {submitting ? 'Verifying credentials...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-4 border-t border-white/20 flex items-start gap-2.5 text-xs text-slate-200">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Public registration and self-service sign-up are disabled. Only the Master Administrator can provision new user accounts.
            </p>
          </div>
        </div>
      </div>

      <LegalFooter compact tone="dark" className="pt-6" />
    </div>
  );
}
