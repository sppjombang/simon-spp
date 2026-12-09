'use client';

import React, { useEffect, useRef, useState } from 'react';
import { hitungRingkasanTemuanSync } from '@/lib/sync-summary';
import type { LaporanTemuanSync } from '@/types/simon';

interface SyncAnomalyPopupProps {
  open: boolean;
  triggerSeq?: number;
  autoDismissMs?: number;
  laporan: LaporanTemuanSync | null;
  checkedAtText?: string | null;
  markingReviewed: boolean;
  onClose: () => void;
  onOpenFullReview: () => void;
  onMarkReviewed: () => void;
  onCariDiPantau: (query: string) => void;
  onFilterKondisiDiPantau: (kondisi: string) => void;
}

interface PreviewItem {
  id: string;
  jenis: 'Ganda' | 'Janggal';
  kunci: string;
  query: string;
  ringkas: string;
}

const EXIT_ANIMATION_MS = 320;

export default function SyncAnomalyPopup({
  open,
  triggerSeq = 0,
  autoDismissMs = 5000,
  laporan,
  checkedAtText,
  markingReviewed,
  onClose,
  onOpenFullReview,
  onMarkReviewed,
  onCariDiPantau,
  onFilterKondisiDiPantau,
}: SyncAnomalyPopupProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [countdownActive, setCountdownActive] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    if (open) {
      setRendered(true);
      setHovered(false);
      setCountdownActive(false);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
          setCountdownActive(true);
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    setCountdownActive(false);
    setHovered(false);
    exitTimerRef.current = setTimeout(() => {
      setRendered(false);
    }, EXIT_ANIMATION_MS);

    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, [open, triggerSeq]);

  useEffect(() => {
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    if (!open || hovered || autoDismissMs <= 0) return;

    setCountdownActive(false);
    const raf = requestAnimationFrame(() => {
      setCountdownActive(true);
    });
    autoCloseTimerRef.current = setTimeout(() => {
      onClose();
    }, autoDismissMs);

    return () => {
      cancelAnimationFrame(raf);
      if (autoCloseTimerRef.current) clearTimeout(autoCloseTimerRef.current);
    };
  }, [open, hovered, triggerSeq, autoDismissMs, onClose]);

  if (!rendered || !laporan) return null;

  const ringkasan = hitungRingkasanTemuanSync(laporan);
  const jmlDuplikat = ringkasan.duplikat;
  const jmlJanggal = ringkasan.janggal;
  const jmlNamaBaru = ringkasan.namaBaru;
  const jmlBarisError = ringkasan.barisError;
  const totalMasalah = ringkasan.total;
  if (totalMasalah === 0) return null;

  const previewItems: PreviewItem[] = [
    ...laporan.daftarAnomaliJanggal.slice(0, 2).map((a, idx) => ({
      id: `j-${a.kunci}-${a.baris}-${idx}`,
      jenis: 'Janggal' as const,
      kunci: a.kunci,
      query: a.kunci.split('/')[0] || a.kunci,
      ringkas: `Baris ${a.baris} • ${a.alasan}`,
    })),
    ...laporan.daftarDuplikat.slice(0, 3).map((d, idx) => ({
      id: `d-${d.kunci}-${idx}`,
      jenis: 'Ganda' as const,
      kunci: d.kunci,
      query: d.kunci.split('/')[0] || d.kunci,
      ringkas: `${d.jumlah}x di sheet • dipakai Baris ${d.terpilihBaris}`,
    })),
  ].slice(0, 3);

  const sisaTemuan = Math.max(0, jmlDuplikat + jmlJanggal - previewItems.length);
  const sumberLabel =
    laporan.sumber === 'MANUAL_SYNC'
      ? 'Sinkronisasi Manual'
      : laporan.sumber === 'IMPOR_EXCEL'
      ? 'Impor File'
      : 'Sinkronisasi Otomatis';
  const waktuTampil = checkedAtText || laporan.waktuTeks;

  return (
    <div
      id="sync-anomaly-popup"
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      aria-label="Notifikasi Kejanggalan Sinkronisasi Google Sheets"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`fixed bottom-4 inset-x-3 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[420px] z-[45] bg-white dark:bg-[#131C33] rounded-2xl shadow-2xl border border-amber-200/90 dark:border-amber-400/30 overflow-hidden transition-all duration-300 ease-out transform ${
        visible
          ? 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 translate-y-4 scale-95 pointer-events-none'
      }`}
    >
      <div className="h-1 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full w-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 origin-left transition-transform ease-linear ${
            countdownActive && open && !hovered ? 'scale-x-0' : 'scale-x-100'
          }`}
          style={{
            transitionDuration:
              countdownActive && open && !hovered ? `${autoDismissMs}ms` : '150ms',
          }}
        />
      </div>

      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-400/30 flex items-center justify-center text-amber-600 dark:text-amber-300 shrink-0 mt-0.5">
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-[13px] font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
                  {`${totalMasalah.toLocaleString('id-ID')} Kejanggalan Ditemukan`}
                </p>
                <span className="px-1.5 py-0.5 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                  {laporan.sudahDitinjau ? 'Sudah Dicek' : 'Perlu Dicek'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {`${sumberLabel} • ${waktuTampil}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pop-up kejanggalan"
            className="w-7 h-7 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-300 shrink-0 transition-smooth"
          >
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {jmlDuplikat > 0 && (
            <button
              type="button"
              onClick={() => onFilterKondisiDiPantau('BERKAS_GANDA')}
              className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 border border-blue-200/80 dark:border-blue-400/30 text-brand-blue dark:text-sky-300 text-[10.5px] font-bold transition-smooth"
            >
              {`${jmlDuplikat.toLocaleString('id-ID')} Berkas Ganda`}
            </button>
          )}
          {jmlJanggal > 0 && (
            <button
              type="button"
              onClick={() => onFilterKondisiDiPantau('DATA_JANGGAL')}
              className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200/80 dark:border-amber-400/30 text-amber-800 dark:text-amber-300 text-[10.5px] font-bold transition-smooth"
            >
              {`${jmlJanggal.toLocaleString('id-ID')} Tahun / Tgl Janggal`}
            </button>
          )}
          {jmlNamaBaru > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/15 border border-purple-200/80 dark:border-purple-400/30 text-purple-800 dark:text-purple-300 text-[10.5px] font-bold">
              {`${jmlNamaBaru.toLocaleString('id-ID')} Nama Petugas Baru`}
            </span>
          )}
          {jmlBarisError > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-200/80 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 text-[10.5px] font-bold">
              {`${jmlBarisError.toLocaleString('id-ID')} Baris Error`}
            </span>
          )}
        </div>

        {previewItems.length > 0 && (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-[#F7F9FC] dark:bg-[#10172A] divide-y divide-slate-200/70 dark:divide-slate-800 max-h-44 overflow-y-auto">
            {previewItems.map((item) => (
              <div
                key={item.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                        item.jenis === 'Ganda'
                          ? 'bg-blue-100/80 dark:bg-blue-500/20 text-brand-blue dark:text-sky-300'
                          : 'bg-amber-100/90 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {item.jenis}
                    </span>
                    <span className="font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                      {item.kunci}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.ringkas}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onCariDiPantau(item.query)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#162038] hover:bg-blue-50 dark:hover:bg-blue-500/15 border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold text-brand-blue dark:text-sky-300 shrink-0 transition-smooth"
                >
                  Cek
                </button>
              </div>
            ))}
            {sisaTemuan > 0 && (
              <div className="px-3 py-1.5 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                {`+${sisaTemuan.toLocaleString('id-ID')} temuan lainnya — klik "Tinjau Detail" untuk melihat semua.`}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <button
              id="btn-popup-open-review"
              type="button"
              onClick={onOpenFullReview}
              className="px-3 py-1.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-[11.5px] font-bold transition-smooth"
            >
              Tinjau Detail
            </button>
            {!laporan.sudahDitinjau && (
              <button
                id="btn-popup-mark-reviewed"
                type="button"
                disabled={markingReviewed}
                onClick={onMarkReviewed}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold transition-smooth"
              >
                {markingReviewed ? 'Menyimpan...' : 'Tandai Sudah Dicek'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1.5 rounded-xl bg-[#F4F7FB] dark:bg-[#162038] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-smooth"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
