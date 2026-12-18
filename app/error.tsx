'use client';

import React from 'react';

export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[50vh] flex items-center justify-center p-6 text-center">
      <div className="max-w-md w-full glass-surface-strong rounded-2xl p-8 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Something went wrong</h2>
        <p className="text-xs text-slate-600">
          An unexpected error occurred while loading this page. Please try again.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg transition-colors"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
