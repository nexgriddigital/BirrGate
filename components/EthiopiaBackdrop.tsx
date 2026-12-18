'use client';

import React, { useState } from 'react';
import Image from 'next/image';

export const ETHIOPIA_BACKDROP_SRC =
  '/assets/aistudio/Internet_Society_Ethiopia_Chapter__Launch__Goals____949e18a1.jpg';

interface EthiopiaBackdropProps {
  variant?: 'landing' | 'auth' | 'console';
}

export function EthiopiaBackdrop({ variant = 'landing' }: EthiopiaBackdropProps) {
  const [imageError, setImageError] = useState(false);

  const isConsole = variant === 'console';

  return (
    <div
      aria-hidden="true"
      className={`no-print fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none ${
        isConsole ? 'bg-[#e7f1f5]' : 'bg-[#06131C]'
      }`}
    >
      {!imageError ? (
        <Image
          src={ETHIOPIA_BACKDROP_SRC}
          alt=""
          fill
          priority
          sizes="100vw"
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          className={
            variant === 'landing'
              ? 'object-cover object-[58%_48%] scale-[1.06] blur-[3px] sm:blur-[4px] brightness-[1.06] contrast-[1.02] saturate-[1.16]'
              : variant === 'auth'
                ? 'object-cover object-center scale-[1.08] blur-[5px] sm:blur-[7px] brightness-[1.02] contrast-[1.02] saturate-[1.12]'
                : 'object-cover object-[58%_48%] scale-[1.08] blur-[10px] sm:blur-[14px] brightness-[1.16] contrast-[0.98] saturate-[1.30]'
          }
        />
      ) : isConsole ? (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_15%_18%,rgba(16,185,129,0.22),transparent_55%),radial-gradient(ellipse_at_85%_16%,rgba(14,165,233,0.22),transparent_55%),radial-gradient(ellipse_at_75%_82%,rgba(245,198,110,0.24),transparent_55%),linear-gradient(155deg,#e9f4f8_0%,#f4f9fb_48%,#eef5f4_100%)]" />
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_60%_45%,rgba(16,185,129,0.28),transparent_55%),radial-gradient(ellipse_at_30%_25%,rgba(30,96,128,0.45),transparent_60%),linear-gradient(160deg,#0a273b_0%,#133e5c_55%,#071926_100%)]" />
      )}

      {/* Luminous, airy contrast veils preserving text readability with background refraction */}
      {variant === 'landing' ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#071d2b]/46 via-[#0b2b40]/28 to-[#051420]/64" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#061926]/52 via-[#071d2b]/20 to-transparent" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_62%_46%,rgba(245,215,160,0.18),transparent_65%)]" />
        </>
      ) : variant === 'auth' ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#071d2b]/54 via-[#0a293e]/38 to-[#051420]/70" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(16,185,129,0.14),transparent_65%)]" />
        </>
      ) : (
        <>
          <div className="absolute inset-0 bg-gradient-to-br from-[#eaf4f8]/56 via-[#f3f8fb]/44 to-[#ecf4f6]/58" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_14%_16%,rgba(16,185,129,0.14),transparent_55%),radial-gradient(ellipse_at_86%_22%,rgba(14,165,233,0.12),transparent_52%),radial-gradient(ellipse_at_78%_84%,rgba(245,205,130,0.16),transparent_55%)]" />
        </>
      )}
    </div>
  );
}
