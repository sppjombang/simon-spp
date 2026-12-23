'use client';

import React from 'react';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#07162E] text-white flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md bg-[#131C33] border border-slate-700/70 rounded-3xl p-7 text-center space-y-4 shadow-2xl">
          <h2 className="text-lg font-extrabold">Terjadi Gangguan Sistem</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Layanan SIMON SPP mengalami gangguan sementara. Silakan muat ulang halaman beberapa
            saat lagi.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="h-10 px-5 rounded-xl bg-[#257CFF] hover:bg-[#1864D9] text-white text-xs font-bold"
          >
            Muat Ulang
          </button>
        </div>
      </body>
    </html>
  );
}
