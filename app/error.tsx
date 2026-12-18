'use client';

import React, { useEffect } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'birrgate_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function isChunkError(error: Error | null | undefined): boolean {
  if (!error) return false;
  if (error.name === 'ChunkLoadError') return true;
  return /Loading chunk [\w-]+ failed|ChunkLoadError|Failed to fetch dynamically imported module|CSS_CHUNK_LOAD_FAILED/i.test(
    error.message || ''
  );
}

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkError(error);

  useEffect(() => {
    if (!chunkError || typeof window === 'undefined') return;
    try {
      const now = Date.now();
      const lastRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
      const lastReload = lastRaw ? Number(lastRaw) : 0;
      if (!Number.isFinite(lastReload) || now - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
        window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
        window.location.reload();
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [chunkError]);

  return (
    <div className="min-h-[50vh] flex items-center justify-center p-6 text-center">
      <div className="max-w-md w-full glass-surface-strong rounded-2xl p-8 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          {chunkError ? 'Update available' : 'Something went wrong'}
        </h2>
        <p className="text-xs text-slate-600">
          {chunkError
            ? 'BirrGate was updated since this tab was opened. Reload to load the latest version.'
            : 'An unexpected error occurred while loading this page. Please try again.'}
        </p>
        <button
          type="button"
          onClick={() => {
            if (chunkError && typeof window !== 'undefined') {
              window.location.reload();
              return;
            }
            reset();
          }}
          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg transition-colors"
        >
          {chunkError ? 'Reload page' : 'Try again'}
        </button>
      </div>
    </div>
  );
}
