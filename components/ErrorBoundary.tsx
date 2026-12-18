'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

const CHUNK_RELOAD_STORAGE_KEY = 'birrgate_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(error: Error | null | undefined): boolean {
  if (!error) return false;
  if (error.name === 'ChunkLoadError') return true;
  const message = error.message || '';
  return /Loading chunk [\w-]+ failed|ChunkLoadError|Failed to fetch dynamically imported module|CSS_CHUNK_LOAD_FAILED/i.test(
    message
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const chunkError = isChunkLoadError(error);
    return {
      hasError: true,
      isChunkError: chunkError,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    if (!isChunkLoadError(error) || typeof window === 'undefined') {
      return;
    }
    try {
      const now = Date.now();
      const lastRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
      const lastReload = lastRaw ? Number(lastRaw) : 0;
      if (!Number.isFinite(lastReload) || now - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
        window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
        window.location.reload();
      }
    } catch {
      // Ignore storage restrictions; fallback UI allows manual reload
    }
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      if (this.state.isChunkError) {
        friendlyMessage =
          'The app was updated or the server restarted since this tab was opened. Reload the page to fetch the latest version.';
      } else {
        try {
          const parsed = JSON.parse(this.state.message);
          if (parsed && typeof parsed.error === 'string') {
            friendlyMessage = `${parsed.error} (${parsed.operationType || 'operation'} on ${parsed.path || 'database'})`;
          }
        } catch {
          // plain text error
        }
      }

      return (
        <div className="min-h-[320px] flex items-center justify-center p-8 bg-slate-50">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                {this.state.isChunkError
                  ? 'Reload required'
                  : 'Unable to complete request'}
              </h2>
            </div>
            <p className="text-sm text-slate-600 break-words leading-relaxed">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                if (this.state.isChunkError && typeof window !== 'undefined') {
                  window.location.reload();
                  return;
                }
                this.setState({ hasError: false, isChunkError: false, message: '' });
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              {this.state.isChunkError ? 'Reload page' : 'Try again'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
