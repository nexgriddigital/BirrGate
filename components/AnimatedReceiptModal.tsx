'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Download,
  Lock,
  Printer,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { formatEtb } from '@/lib/api-keys';
import { buildShareableReceiptText, RECEIPT_DISCLAIMER } from '@/lib/receipts';
import { downloadReceiptPdf } from '@/lib/receipt-pdf';
import type { ReceiptRecord } from '@/lib/types';

interface AnimatedReceiptModalProps {
  receipt: ReceiptRecord | null;
  open: boolean;
  shareUrl?: string;
  onClose: () => void;
}

export function AnimatedReceiptModal({
  receipt,
  open,
  shareUrl,
  onClose,
}: AnimatedReceiptModalProps) {
  if (!open || !receipt) return null;

  return (
    <AnimatedReceiptDialog
      key={receipt.txRef}
      receipt={receipt}
      shareUrl={shareUrl}
      onClose={onClose}
    />
  );
}

function AnimatedReceiptDialog({
  receipt,
  shareUrl,
  onClose,
}: {
  receipt: ReceiptRecord;
  shareUrl?: string;
  onClose: () => void;
}) {
  const [replayCount, setReplayCount] = useState(0);
  const [animationComplete, setAnimationComplete] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAnimationComplete(true);
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [replayCount]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleReplay = () => {
    setAnimationComplete(false);
    setReplayCount((c) => c + 1);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    void downloadReceiptPdf(receipt);
  };

  const handleShare = async () => {
    const text = buildShareableReceiptText(receipt, shareUrl);
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `BirrGate Receipt ${receipt.receiptNumber}`,
          text,
          url: shareUrl,
        });
        setShareFeedback('Receipt shared with disclaimer');
      } else {
        await navigator.clipboard?.writeText(text);
        setShareFeedback('Receipt & disclaimer copied');
      }
    } catch {
      await navigator.clipboard?.writeText(text);
      setShareFeedback('Receipt & disclaimer copied');
    }
    window.setTimeout(() => setShareFeedback(null), 2400);
  };

  const formattedVerifiedAt = new Date(receipt.verifiedAt).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const formattedIssuedAt = new Date(receipt.createdAt).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center glass-overlay p-2.5 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="animated-receipt-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md my-auto max-h-[94dvh] overflow-y-auto overscroll-contain flex flex-col items-center pb-[env(safe-area-inset-bottom)]">
        {/* Top Printer Slot Bar (Hidden on Print) */}
        <div className="no-print w-full glass-dark-strong border-b-0 text-slate-100 rounded-t-2xl px-4 py-2.5 sm:py-3 flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                animationComplete ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span className="text-xs font-mono tracking-wide text-slate-200 truncate">
              {animationComplete ? 'Receipt Issued' : 'Printing Verified Receipt...'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay receipt animation"
              title="Replay receipt animation"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt modal"
              className="min-h-[40px] min-w-[40px] -mr-1.5 inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Receipt Paper Feed Slot Shadow */}
        <div className="no-print w-[96%] h-1.5 bg-slate-950 rounded-b-sm" />

        {/* Unfolding Receipt Container (Printable Area) */}
        <div className="w-full px-1 sm:px-2 overflow-hidden">
          <motion.div
            key={replayCount}
            id="birrgate-printable-receipt"
            initial={{ opacity: 0, y: -42, scaleY: 0.68 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'top center' }}
            className="bg-white/92 backdrop-blur-xl border-x border-b border-white/85 rounded-b-2xl shadow-xl p-4 sm:p-6 space-y-4 sm:space-y-5"
          >
            {/* Brand + Receipt Number Header */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.35 }}
              className="flex flex-col items-center text-center gap-2"
            >
              <div className="w-11 h-11 rounded-full border border-slate-200/80 bg-white/95 p-1.5 shadow-xs">
                <Image
                  src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
                  alt="BirrGate"
                  width={40}
                  height={40}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
              <div>
                <h2
                  id="animated-receipt-title"
                  className="text-base font-bold tracking-tight text-slate-900"
                >
                  BirrGate Payment Gateway
                </h2>
                <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-700 font-semibold mt-0.5">
                  Internal Telebirr Payment Receipt
                </p>
                <p className="text-xs font-mono text-slate-500 mt-1">
                  {receipt.receiptNumber}
                </p>
              </div>
            </motion.div>

            {/* Verified Amount Block */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.38, duration: 0.35 }}
              className="glass-subtle rounded-xl p-4 text-center space-y-1.5"
            >
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 tracking-wide">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>PAID · TELEBIRR SMS VERIFIED</span>
              </div>
              <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 tracking-tight">
                {formatEtb(receipt.amount)}{' '}
                <span className="text-sm font-medium text-slate-500">ETB</span>
              </p>
            </motion.div>

            {/* Perforated Divider */}
            <div className="border-t border-dashed border-slate-300" />

            {/* Transaction Ledger Lines */}
            <motion.dl
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.56, duration: 0.4 }}
              className="space-y-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Receipt Number</dt>
                <dd className="font-mono font-semibold text-slate-900 text-right">
                  {receipt.receiptNumber}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Telebirr Ref</dt>
                <dd className="font-mono font-semibold text-slate-900 text-right">
                  {receipt.telebirrRefNumber}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Merchant Project</dt>
                <dd className="font-medium text-slate-900 text-right">
                  {receipt.projectName}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Pay-To Account</dt>
                <dd className="text-slate-900 text-right">
                  {receipt.merchantTelebirrName} ({receipt.merchantTelebirrNumber})
                </dd>
              </div>
              {receipt.customerName && (
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Customer</dt>
                  <dd className="text-slate-900 text-right">{receipt.customerName}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Environment</dt>
                <dd className="text-slate-900 text-right">
                  {receipt.environment === 'live' ? 'Live Production' : 'Test Sandbox'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Verified Device</dt>
                <dd className="font-mono text-slate-700 text-right">
                  {receipt.verifiedByDeviceId}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Verified At</dt>
                <dd className="font-mono text-slate-700 text-right">
                  {formattedVerifiedAt}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-500">Issued At</dt>
                <dd className="font-mono text-slate-700 text-right">
                  {formattedIssuedAt}
                </dd>
              </div>
              {receipt.description && (
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-slate-500 shrink-0">Description</dt>
                  <dd className="text-slate-800 text-right">{receipt.description}</dd>
                </div>
              )}
              <div className="pt-1 border-t border-slate-100">
                <dt className="text-slate-500 mb-0.5">Transaction Reference (txRef)</dt>
                <dd className="font-mono text-[11px] text-slate-800 break-all">
                  {receipt.txRef}
                </dd>
              </div>
            </motion.dl>

            {/* Perforated Divider */}
            <div className="border-t border-dashed border-slate-300" />

            {/* Immutable Legal Disclaimer — Non-Editable & Always Preserved */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.78, duration: 0.35 }}
              data-testid="receipt-legal-disclaimer"
              className="bg-amber-50/85 border border-amber-200/85 rounded-lg p-3 space-y-1 text-left select-none"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                <Lock className="w-3 h-3 text-amber-700 shrink-0" />
                <span>Legal Notice · Non-Editable</span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-950 font-medium">
                {RECEIPT_DISCLAIMER}
              </p>
            </motion.div>

            {/* Thermal Footer Stamp */}
            <div className="text-center pt-1">
              <p className="text-[10px] font-mono tracking-widest uppercase text-slate-400">
                {receipt.receiptNumber} · AUDIT VERIFIED
              </p>
            </div>
          </motion.div>
        </div>

        {/* Receipt Action Controls (Reveal smoothly after unfolding finishes; Hidden on Print) */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{
            opacity: animationComplete ? 1 : 0.35,
            y: animationComplete ? 0 : 4,
          }}
          transition={{ duration: 0.3 }}
          className="no-print w-full mt-4 space-y-2.5 px-1 sm:px-2"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-900 glass-btn rounded-xl shadow-xs transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Again</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-900 glass-btn rounded-xl shadow-xs transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Receipt</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              className="col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-900 glass-btn rounded-xl shadow-xs transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{shareFeedback || 'Share'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 glass-cta-emerald rounded-xl shadow-sm transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>Done</span>
          </button>
        </motion.div>
      </div>
    </div>
  );
}
