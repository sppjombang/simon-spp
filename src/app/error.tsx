'use client';

import React from 'react';
import Link from 'next/link';

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#131C33] rounded-[24px] shadow-card border border-slate-200/70 dark:border-slate-700/70 p-7 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/30 flex items-center justify-center text-rose-600 dark:text-rose-300 font-extrabold text-lg">
          !
        </div>
        <div className="space-y-1.5">
          <h2 className="text-[18px] font-extrabold text-slate-900 dark:text-white">
            Terjadi Gangguan Saat Memuat Halaman
          </h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Mohon maaf, terjadi kesalahan tak terduga. Silakan coba muat ulang atau kembali ke
            Beranda SIMON SPP.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2.5 pt-2">
          <Link
            href="/"
            className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#162038] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center"
          >
            Beranda
          </Link>
          <button
            type="button"
            onClick={() => reset()}
            className="h-10 px-5 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-bold shadow-blue-glow"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    </div>
  );
}
