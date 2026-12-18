import React from 'react';

export default function Custom500() {
  return (
    <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6 text-center">
      <div className="max-w-md w-full bg-slate-800 rounded-2xl p-8 space-y-4">
        <h1 className="text-xl font-bold">500 — Server Error</h1>
        <p className="text-xs text-slate-400">
          BirrGate encountered an unexpected internal server error.
        </p>
      </div>
    </div>
  );
}
