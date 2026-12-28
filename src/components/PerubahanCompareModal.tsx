'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { bangunPerbandinganLengkap, labelModeUbah } from '@/lib/change-diff';
import { formatJamWib, formatTanggalLengkapWib } from '@/lib/time-wib';
import type { RiwayatPerubahanItem } from '@/types/simon';

interface PerubahanCompareModalProps {
  item: RiwayatPerubahanItem | null;
  /** Jumlah perubahan lebih baru pada berkas yang sama (untuk peringatan aman sebelum Undo). */
  newerChangeCount?: number;
  /** Buka langsung ke mode konfirmasi Undo jika dipicu dari tombol Undo kartu. */
  startInUndoConfirm?: boolean;
  undoing: boolean;
  onClose: () => void;
  onConfirmUndo: (item: RiwayatPerubahanItem) => Promise<void>;
  onLihatBerkas: (berkasLabel: string) => void;
}

export default function PerubahanCompareModal({
  item,
  newerChangeCount = 0,
  startInUndoConfirm = false,
  undoing,
  onClose,
  onConfirmUndo,
  onLihatBerkas,
}: PerubahanCompareModalProps) {
  const [prevItemId, setPrevItemId] = useState<number | null>(item?.id ?? null);
  const [tampilSemua, setTampilSemua] = useState(false);
  const [konfirmasiUndo, setKonfirmasiUndo] = useState(startInUndoConfirm);

  if ((item?.id ?? null) !== prevItemId) {
    setPrevItemId(item?.id ?? null);
    setTampilSemua(false);
    setKonfirmasiUndo(startInUndoConfirm);
  }

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !undoing) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, undoing, onClose]);

  const compareData = useMemo(() => {
    if (!item) return { rows: [], hasFullSnapshot: false };
    return bangunPerbandinganLengkap({
      aksi: item.aksi,
      detailPerubahan: item.detailPerubahan,
    });
  }, [item]);

  if (!item) return null;

  const changedRows = compareData.rows.filter((r) => r.berubah);
  const visibleRows =
    tampilSemua || !compareData.hasFullSnapshot
      ? compareData.rows
      : changedRows.length > 0
      ? changedRows
      : compareData.rows;

  const aksiBadge =
    item.aksi === 'TAMBAH'
      ? {
          text: 'Ditambah',
          cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-400/30',
        }
      : item.aksi === 'HAPUS'
      ? {
          text: 'Dihapus',
          cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-400/30',
        }
      : {
          text: 'Diubah',
          cls: 'bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 border-blue-200/80 dark:border-blue-400/30',
        };

  const undoBtnLabel =
    item.aksi === 'HAPUS'
      ? 'Pulihkan Berkas (Undo)'
      : item.aksi === 'TAMBAH'
      ? 'Batalkan Tambah (Undo)'
      : 'Kembalikan ke Sebelumnya (Undo)';

  const undoConfirmDesc =
    item.aksi === 'HAPUS'
      ? `Berkas ${item.berkasLabel} akan dipulihkan kembali ke Kelola Berkas menggunakan data terakhir sebelum dihapus.`
      : item.aksi === 'TAMBAH'
      ? `Berkas ${item.berkasLabel} yang baru ditambahkan akan dihapus dari SIMON (serta dari Google Sheets jika sync 2 arah aktif).`
      : `Seluruh kolom berkas ${item.berkasLabel} akan dikembalikan ke nilai pada kolom "Data Sebelumnya" di atas.`;

  const alreadyUndone = Boolean(item.detailPerubahan.undoneAtISO);

  return (
    <div
      id="perubahan-compare-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !undoing) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/70 rounded-[22px] shadow-2xl overflow-hidden">
        {/* Header Modal */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${aksiBadge.cls}`}
              >
                {aksiBadge.text}
              </span>
              {item.aksi === 'UBAH' && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                  {labelModeUbah(item.detailPerubahan.mode)}
                </span>
              )}
              {item.detailPerubahan.isUndo && (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-400/30 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                  Hasil Undo
                </span>
              )}
              {alreadyUndone && (
                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10.5px] font-bold">
                  {`Sudah di-Undo (${formatJamWib(item.detailPerubahan.undoneAtISO!)})`}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-bold tabular-nums">
                {`${item.jumlahPerubahanHariIni}× perubahan di hari ini`}
              </span>
            </div>

            <h2
              id="compare-modal-title"
              className="text-[16px] sm:text-[18px] font-extrabold text-slate-900 dark:text-white leading-snug"
            >
              <span>{`Perbandingan Data · ${item.berkasLabel}`}</span>
              {item.namaPemohon && (
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {` · ${item.namaPemohon}`}
                </span>
              )}
            </h2>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              {`${formatTanggalLengkapWib(item.tanggalWib)}, ${item.jamWib} · oleh ${
                item.diubahOleh
              }`}
              {item.wilayah && item.wilayah !== '-' ? ` · ${item.wilayah}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={undoing}
            aria-label="Tutup modal perbandingan"
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-smooth disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Filter Bar Modal */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#F8FAFD] dark:bg-[#0D1426] border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {compareData.hasFullSnapshot ? (
            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/90">
              <button
                type="button"
                onClick={() => setTampilSemua(false)}
                className={`px-3 py-1.5 rounded-[10px] text-xs font-bold transition-smooth ${
                  !tampilSemua
                    ? 'bg-white dark:bg-[#162038] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {`Hanya Yang Berubah (${changedRows.length})`}
              </button>
              <button
                type="button"
                onClick={() => setTampilSemua(true)}
                className={`px-3 py-1.5 rounded-[10px] text-xs font-bold transition-smooth ${
                  tampilSemua
                    ? 'bg-white dark:bg-[#162038] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {`Semua Kolom (${compareData.rows.length})`}
              </button>
            </div>
          ) : (
            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
              Catatan lama (sebelum snapshot penuh aktif) · menampilkan kolom yang terekam
            </span>
          )}

          <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
            Kiri: Data Sebelumnya · Kanan: Data Sesudah
          </span>
        </div>

        {/* Isi Perbandingan 2 Kolom */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4">
          {visibleRows.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Tidak ada rincian perubahan kolom yang tersimpan untuk catatan ini.
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden">
              {/* Header Kolom Desktop */}
              <div className="hidden sm:grid sm:grid-cols-12 bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/80 dark:border-slate-700/70 text-[11px] font-bold uppercase tracking-wider">
                <div className="col-span-3 px-3.5 py-2.5 text-slate-500 dark:text-slate-400">
                  Kolom Berkas
                </div>
                <div className="col-span-4 px-3.5 py-2.5 text-rose-700 dark:text-rose-300 border-l border-slate-200/70 dark:border-slate-700/60">
                  {item.aksi === 'TAMBAH' ? 'Sebelumnya (Belum Ada)' : 'Data Sebelumnya'}
                </div>
                <div className="col-span-5 px-3.5 py-2.5 text-emerald-700 dark:text-emerald-300 border-l border-slate-200/70 dark:border-slate-700/60">
                  {item.aksi === 'HAPUS' ? 'Sesudah (Dihapus)' : 'Data Sesudah'}
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleRows.map((row) => (
                  <div
                    key={row.field}
                    className={`grid grid-cols-1 sm:grid-cols-12 text-xs ${
                      row.berubah
                        ? 'bg-white dark:bg-[#10172A]'
                        : 'bg-slate-50/50 dark:bg-[#0D1426]/60'
                    }`}
                  >
                    <div className="sm:col-span-3 px-3.5 py-2.5 flex items-center justify-between sm:justify-start gap-2 font-bold text-slate-700 dark:text-slate-300">
                      <span>{row.label}</span>
                      {row.berubah && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 text-[10px] font-bold">
                          Berubah
                        </span>
                      )}
                    </div>

                    <div
                      className={`sm:col-span-4 px-3.5 py-2 sm:py-2.5 sm:border-l border-slate-100 dark:border-slate-800 break-words ${
                        row.berubah
                          ? 'bg-rose-50/60 dark:bg-rose-500/10 text-rose-800 dark:text-rose-200'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="sm:hidden block text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-300 mb-0.5">
                        Sebelum
                      </span>
                      <span className={row.berubah && item.aksi === 'UBAH' ? 'line-through' : ''}>
                        {row.lama || '-'}
                      </span>
                    </div>

                    <div
                      className={`sm:col-span-5 px-3.5 py-2 sm:py-2.5 sm:border-l border-slate-100 dark:border-slate-800 break-words ${
                        row.berubah
                          ? 'bg-emerald-50/70 dark:bg-emerald-500/10 text-slate-900 dark:text-emerald-100 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="sm:hidden block text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-0.5">
                        Sesudah
                      </span>
                      <span>{row.baru || '-'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Peringatan jika ada perubahan lebih baru setelah entri ini */}
          {item.bisaUndo && newerChangeCount > 0 && (
            <div className="mt-3 rounded-xl bg-amber-50 dark:bg-amber-500/12 border border-amber-200/80 dark:border-amber-400/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <strong>Perhatian:</strong> Setelah catatan ini masih ada{' '}
              <strong>{newerChangeCount} perubahan lebih baru</strong> pada berkas yang sama di
              hari ini. Jika Anda melakukan Undo pada titik ini, data berkas akan dikembalikan ke
              kondisi sebelum perubahan ini (menimpa perubahan setelahnya, dan tetap tercatat di
              history).
            </div>
          )}

          {/* Panel Konfirmasi 2 Langkah Undo */}
          {konfirmasiUndo && item.bisaUndo && (
            <div className="mt-3 rounded-2xl bg-blue-50/80 dark:bg-blue-500/12 border border-blue-200 dark:border-blue-400/30 p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Konfirmasi Pembatalan Perubahan (Undo)
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {undoConfirmDesc}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={undoing}
                  onClick={() => void onConfirmUndo(item)}
                  className="h-9 px-4 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-bold shadow-blue-glow transition-smooth disabled:opacity-60 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                >
                  {undoing && (
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white/35 border-t-white animate-spin" />
                  )}
                  <span>{undoing ? 'Mengembalikan...' : 'Ya, Kembalikan Sekarang'}</span>
                </button>
                <button
                  type="button"
                  disabled={undoing}
                  onClick={() => setKonfirmasiUndo(false)}
                  className="h-9 px-3.5 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-smooth disabled:opacity-50"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Modal */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-[#F8FAFD] dark:bg-[#0D1426] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {item.aksi !== 'HAPUS' && (
              <button
                type="button"
                onClick={() => onLihatBerkas(item.berkasLabel)}
                className="h-9 px-3.5 rounded-xl bg-white dark:bg-[#131C33] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
              >
                Buka di Pantau Berkas
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={undoing}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-smooth disabled:opacity-50"
            >
              Tutup
            </button>

            {item.bisaUndo ? (
              !konfirmasiUndo && (
                <button
                  type="button"
                  onClick={() => setKonfirmasiUndo(true)}
                  className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                >
                  <svg
                    className="w-3.5 h-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3"
                    />
                  </svg>
                  <span>{undoBtnLabel}</span>
                </button>
              )
            ) : !alreadyUndone ? (
              <span
                title="Undo hanya tersedia untuk perubahan baru yang memiliki snapshot lengkap"
                className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 text-[11.5px] font-semibold inline-flex items-center cursor-not-allowed"
              >
                Undo tidak tersedia (log lama)
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
