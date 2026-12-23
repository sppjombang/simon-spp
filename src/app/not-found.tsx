import React from 'react';
import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1121] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#131C33] rounded-[24px] shadow-card border border-slate-200/70 dark:border-slate-700/70 p-8 text-center space-y-4">
        <span className="inline-block px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-brand-blue text-xs font-extrabold">
          404
        </span>
        <h1 className="text-[20px] font-extrabold text-slate-900 dark:text-white">
          Halaman Tidak Ditemukan
        </h1>
        <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Tautan yang Anda buka tidak tersedia pada portal SIMON SPP ATR/BPN Kab. Jombang.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex h-10 px-5 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-bold items-center justify-center shadow-blue-glow"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}
