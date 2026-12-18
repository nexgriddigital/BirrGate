'use client';

import React, { useState } from 'react';
import Image from 'next/image';

export const ETHIOPIA_BACKDROP_SRC =
  '/assets/aistudio/Internet_Society_Ethiopia_Chapter__Launch__Goals____949e18a1.jpg';

interface EthiopiaBackdropProps {
  variant?: 'landing' | 'auth';
}

export function EthiopiaBackdrop({ variant = 'landing' }: EthiopiaBackdropProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden bg-[#06131C] pointer-events-none select-none"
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
              : 'object-cover object-center scale-[1.08] blur-[5px] sm:blur-[7px] brightness-[1.02] contrast-[1.02] saturate-[1.12]'
          }
        />
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_60%_45%,rgba(16,185,129,0.28),transparent_55%),radial-gradient(ellipse_at_30%_25%,rgba(30,96,128,0.45),transparent_60%),linear-gradient(160deg,#0a273b_0%,#133e5c_55%,#071926_100%)]" />
      )}

      {/* Luminous, airy contrast veils preserving text readability with higher background visibility */}
      {variant === 'landing' ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#071d2b]/46 via-[#0b2b40]/28 to-[#051420]/64" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#061926]/52 via-[#071d2b]/20 to-transparent" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_62%_46%,rgba(245,215,160,0.18),transparent_65%)]" />
        </>
      ) : (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#071d2b]/54 via-[#0a293e]/38 to-[#051420]/70" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(16,185,129,0.14),transparent_65%)]" />
        </>
      )}
    </div>
  );
}
