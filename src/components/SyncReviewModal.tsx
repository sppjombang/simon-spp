'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { hitungRingkasanTemuanSync } from '@/lib/sync-summary';
import type { LaporanTemuanSync } from '@/types/simon';

interface SyncReviewModalProps {
  open: boolean;
  laporan: LaporanTemuanSync | null;
  markingReviewed: boolean;
  onClose: () => void;
  onMarkReviewed: () => void;
  onCariDiPantau: (query: string) => void;
  onFilterKondisiDiPantau: (kondisi: string) => void;
  onBukaAturNama: () => void;
}

type ReviewTab = 'duplikat' | 'janggal' | 'lainnya';

export default function SyncReviewModal({
  open,
  laporan,
  markingReviewed,
  onClose,
  onMarkReviewed,
  onCariDiPantau,
  onFilterKondisiDiPantau,
  onBukaAturNama,
}: SyncReviewModalProps) {
  const [tab, setTab] = useState<ReviewTab>('duplikat');
  const [cariLokal, setCariLokal] = useState('');

  useEffect(() => {
    if (!open || !laporan) return;
    setCariLokal('');
    if (laporan.daftarDuplikat.length > 0) {
      setTab('duplikat');
    } else if (laporan.daftarAnomaliJanggal.length > 0) {
      setTab('janggal');
    } else {
      setTab('lainnya');
    }
  }, [open, laporan]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const duplikatFiltered = useMemo(() => {
    if (!laporan) return [];
    const q = cariLokal.trim().toLowerCase();
    if (!q) return laporan.daftarDuplikat;
    return laporan.daftarDuplikat.filter(
      (d) =>
        d.kunci.toLowerCase().includes(q) ||
        d.detail.toLowerCase().includes(q) ||
        String(d.terpilihBaris).includes(q)
    );
  }, [laporan, cariLokal]);

  const janggalFiltered = useMemo(() => {
    if (!laporan) return [];
    const q = cariLokal.trim().toLowerCase();
    if (!q) return laporan.daftarAnomaliJanggal;
    return laporan.daftarAnomaliJanggal.filter(
      (a) =>
        a.kunci.toLowerCase().includes(q) ||
        a.alasan.toLowerCase().includes(q) ||
        String(a.baris).includes(q)
    );
  }, [laporan, cariLokal]);

  if (!open || !laporan) return null;

  const ringkasan = hitungRingkasanTemuanSync(laporan);
  const totalMasalah = ringkasan.total;

  const sumberLabel =
    laporan.sumber === 'AUTO_SYNC'
      ? 'Auto-Sync Google Sheets'
      : laporan.sumber === 'MANUAL_SYNC'
      ? 'Sinkronisasi Google Sheets'
      : 'Impor File Excel';

  return (
    <div
      id="sync-review-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Tinjau Temuan Bermasalah Sinkronisasi"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-navy-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-[#131C33] rounded-[24px] shadow-2xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden my-auto">
        <div className="px-5 sm:px-7 py-4 sm:py-5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-300 text-[10.5px] font-bold">
                {sumberLabel}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                  laporan.sudahDitinjau
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                {laporan.sudahDitinjau ? 'Sudah Dicek' : 'Perlu Ditinjau'}
              </span>
            </div>
            <h2 className="text-[17px] sm:text-[18px] font-extrabold text-slate-900 dark:text-slate-100 mt-1.5">
              Tinjau Berkas Bermasalah Saja
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {`${laporan.namaFile || 'Google Sheets'} • ${laporan.waktuTeks} • ${laporan.jumlahValid.toLocaleString(
                'id-ID'
              )} berkas valid`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Tinjau Temuan"
            className="w-9 h-9 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 transition-smooth"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {totalMasalah === 0 ? (
            <div className="p-5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/30 text-center space-y-1.5">
              <p className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                Semua Berkas Bersih
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                Tidak ditemukan berkas ganda, tahun/tanggal janggal, nama petugas baru, ataupun
                baris error pada sinkronisasi terakhir.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 w-fit">
                  <button
                    type="button"
                    onClick={() => setTab('duplikat')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-smooth ${
                      tab === 'duplikat'
                        ? 'bg-white dark:bg-[#1E2B48] text-brand-blue dark:text-sky-300 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {`Berkas Ganda (${ringkasan.duplikat.toLocaleString('id-ID')})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('janggal')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-smooth ${
                      tab === 'janggal'
                        ? 'bg-white dark:bg-[#1E2B48] text-amber-700 dark:text-amber-300 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {`Tahun / Tgl Janggal (${ringkasan.janggal.toLocaleString('id-ID')})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('lainnya')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-smooth ${
                      tab === 'lainnya'
                        ? 'bg-white dark:bg-[#1E2B48] text-purple-700 dark:text-purple-300 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {`Nama Baru & Baris (${(
                      ringkasan.namaBaru + ringkasan.barisError
                    ).toLocaleString('id-ID')})`}
                  </button>
                </div>

                {tab !== 'lainnya' && (
                  <input
                    type="search"
                    value={cariLokal}
                    onChange={(e) => setCariLokal(e.target.value)}
                    placeholder="Cari no. berkas / baris / alasan..."
                    className="w-full sm:w-60 px-3 py-1.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-brand-blue"
                  />
                )}
              </div>

              {tab === 'duplikat' && (
                <div className="border border-slate-200 dark:border-slate-700/70 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Nomor Berkas Muncul Lebih dari 1x
                    </span>
                    {laporan.daftarDuplikat.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onFilterKondisiDiPantau('BERKAS_GANDA')}
                        className="text-[11.5px] font-bold text-brand-blue hover:underline"
                      >
                        Lihat Semua di Pantau Berkas →
                      </button>
                    )}
                  </div>
                    {ringkasan.duplikat > laporan.daftarDuplikat.length && (
                      <div className="px-4 py-2 bg-blue-50/70 dark:bg-blue-500/10 border-b border-slate-200 dark:border-slate-700/70 text-[11px] text-slate-600 dark:text-slate-300">
                        {`Menampilkan ${laporan.daftarDuplikat.length.toLocaleString(
                          'id-ID'
                        )} sampel pertama dari total ${ringkasan.duplikat.toLocaleString(
                          'id-ID'
                        )} berkas ganda. Klik "Lihat Semua di Pantau Berkas →" untuk daftar lengkap.`}
                      </div>
                    )}
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {duplikatFiltered.length === 0 ? (
                      <p className="p-5 text-center text-slate-500 dark:text-slate-400">
                        {laporan.daftarDuplikat.length === 0
                          ? 'Tidak ada berkas ganda pada sinkronisasi ini.'
                          : 'Tidak ada hasil yang cocok dengan pencarian.'}
                      </p>
                    ) : (
                      duplikatFiltered.map((d) => {
                        const noCari = d.kunci.split('/')[0] || d.kunci;
                        return (
                          <div
                            key={d.kunci}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                                  {d.kunci}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 text-[10.5px] font-bold">
                                  {`${d.jumlah}x • Dipilih Baris ${d.terpilihBaris}`}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                                {d.detail}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onCariDiPantau(noCari)}
                              className="px-3 py-1.5 rounded-lg bg-[#F4F7FB] dark:bg-[#162038] hover:bg-blue-50 dark:hover:bg-blue-500/15 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-brand-blue dark:text-sky-300 shrink-0 w-fit transition-smooth"
                            >
                              Cek Berkas
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {tab === 'janggal' && (
                <div className="border border-amber-200/80 dark:border-amber-400/30 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-amber-50/70 dark:bg-amber-500/15 border-b border-amber-200/80 dark:border-amber-400/30 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      Penomoran Tahun / Tanggal Janggal atau Kosong
                    </span>
                    {laporan.daftarAnomaliJanggal.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onFilterKondisiDiPantau('DATA_JANGGAL')}
                        className="text-[11.5px] font-bold text-amber-800 dark:text-amber-300 hover:underline"
                      >
                        Saring Semua di Pantau Berkas →
                      </button>
                    )}
                  </div>
                    {ringkasan.janggal > laporan.daftarAnomaliJanggal.length && (
                      <div className="px-4 py-2 bg-amber-50/80 dark:bg-amber-500/10 border-b border-amber-200/80 dark:border-amber-400/30 text-[11px] text-amber-800 dark:text-amber-300">
                        {`Menampilkan ${laporan.daftarAnomaliJanggal.length.toLocaleString(
                          'id-ID'
                        )} sampel pertama dari total ${ringkasan.janggal.toLocaleString(
                          'id-ID'
                        )} berkas janggal. Klik "Saring Semua di Pantau Berkas →" untuk daftar lengkap.`}
                      </div>
                    )}
                    <div className="max-h-72 overflow-y-auto divide-y divide-amber-100/80 dark:divide-amber-500/20 text-xs">
                    {janggalFiltered.length === 0 ? (
                      <p className="p-5 text-center text-slate-500 dark:text-slate-400">
                        {laporan.daftarAnomaliJanggal.length === 0
                          ? 'Tidak ada tahun atau tanggal janggal pada sinkronisasi ini.'
                          : 'Tidak ada hasil yang cocok dengan pencarian.'}
                      </p>
                    ) : (
                      janggalFiltered.map((a, idx) => {
                        const noCari = a.kunci.split('/')[0] || a.kunci;
                        return (
                          <div
                            key={`${a.kunci}-${a.baris}-${idx}`}
                            className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                                  {a.kunci}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-amber-100/80 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10.5px] font-bold">
                                  {`Baris ${a.baris}`}
                                </span>
                              </div>
                              <p className="text-[11.5px] text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                                {a.alasan}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onCariDiPantau(noCari)}
                              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#162038] hover:bg-amber-50 dark:hover:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300 shrink-0 w-fit transition-smooth"
                            >
                              Cek Berkas
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {tab === 'lainnya' && (
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {`Nama Petugas Belum Dikenal (${ringkasan.namaBaru.toLocaleString('id-ID')})`}
                      </span>
                      <button
                        type="button"
                        onClick={onBukaAturNama}
                        className="text-[11.5px] font-bold text-brand-blue hover:underline"
                      >
                        Atur Alias Petugas →
                      </button>
                    </div>
                    {laporan.namaBaruList.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Semua nama petugas pada sheet sudah dikenali.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {laporan.namaBaruList.map(([nama, cnt]) => (
                          <span
                            key={nama}
                            className="px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-400/30 text-purple-800 dark:text-purple-300 text-[11px] font-semibold"
                          >
                            {`${nama} (${cnt})`}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-3.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Baris Error (#VALUE!, dll.)
                      </p>
                      <p className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {laporan.barisErrorDilewati.toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Baris Kosong Dilewati
                      </p>
                      <p className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {laporan.barisKosongDilewati.toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tidak Ada di Sheet Baru
                      </p>
                      <p className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {laporan.berkasHilangCount.toLocaleString('id-ID')}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-5 sm:px-7 py-3.5 bg-[#F7F9FC] dark:bg-[#10172A] border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
            Menampilkan hanya berkas yang perlu diperhatikan agar tidak mengganggu data utama.
          </p>
          <div className="flex items-center gap-2 ml-auto">
            {!laporan.sudahDitinjau && (
              <button
                type="button"
                disabled={markingReviewed}
                onClick={onMarkReviewed}
                className="px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-60 text-white text-xs font-semibold shadow-blue-glow transition-smooth"
              >
                {markingReviewed ? 'Menyimpan...' : 'Tandai Sudah Dicek'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white dark:bg-[#162038] border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
