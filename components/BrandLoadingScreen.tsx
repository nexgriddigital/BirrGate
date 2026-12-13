'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';

export const BRAND_LOADING_MIN_MS = 7_000;

const BRAND_NAME = 'BirrGate Payment Gateway';

interface BrandLoadingScreenProps {
  text?: string;
  compact?: boolean;
}

export function BrandLoadingScreen({
  text = BRAND_NAME,
  compact = false,
}: BrandLoadingScreenProps) {
  const [charCount, setCharCount] = useState(1);

  useEffect(() => {
    if (charCount >= text.length) return;

    const timer = window.setTimeout(() => {
      setCharCount((prev) => Math.min(text.length, prev + 1));
    }, 110);

    return () => window.clearTimeout(timer);
  }, [charCount, text.length]);

  const typedText = text.slice(0, charCount);
  const isDefaultBrand = text === BRAND_NAME;

  return (
    <div
      role="status"
      aria-label="Loading BirrGate Payment Gateway"
      className={
        compact
          ? 'bg-white border border-slate-200 rounded-xl p-8 flex flex-col items-center justify-center text-center gap-4'
          : 'min-h-[60vh] flex flex-col items-center justify-center text-center gap-4 py-16'
      }
    >
      <div className="relative w-20 h-20 flex items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-slate-200/80"
        />
        <motion.div
          aria-hidden="true"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.35, repeat: Infinity, ease: 'linear' }}
          className="absolute inset-0 rounded-full border-[2.5px] border-transparent border-t-emerald-600 border-r-blue-900"
        />
        <motion.div
          animate={{ scale: [1, 1.04, 1], opacity: [0.94, 1, 0.94] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          className="relative w-14 h-14 rounded-full bg-white border border-slate-100 shadow-xs p-2.5 flex items-center justify-center"
        >
          <Image
            src="/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg"
            alt="BirrGate Logo"
            width={44}
            height={44}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain rounded-full"
          />
        </motion.div>
      </div>

      <p className="text-base sm:text-lg font-semibold tracking-tight min-h-[1.75rem] flex items-center justify-center">
        {isDefaultBrand ? (
          <span className="whitespace-pre">
            <span className="text-slate-900">{typedText.slice(0, 4)}</span>
            <span className="text-emerald-700">{typedText.slice(4, 8)}</span>
            <span className="text-slate-700 font-medium">
              {typedText.slice(8)}
            </span>
          </span>
        ) : (
          <span className="whitespace-pre text-slate-900">{typedText}</span>
        )}
        <motion.span
          aria-hidden="true"
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 0.75, repeat: Infinity, ease: 'linear' }}
          className="inline-block w-[2.5px] h-5 bg-emerald-700 ml-1 align-middle"
        />
      </p>
    </div>
  );
}
