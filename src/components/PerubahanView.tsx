'use client';

import React, { useMemo, useState } from 'react';
import { labelModeUbah } from '@/lib/change-diff';
import { formatJamWib, formatTanggalLengkapWib, geserHariWibISO } from '@/lib/time-wib';
import type {
  AksiPerubahanKelola,
  RingkasanPerubahanHari,
  RingkasanPerubahanPeriode,
  RiwayatPerubahanItem,
} from '@/types/simon';

type ModeTampilanHistory = 'PER_BERKAS' | 'KRONOLOGIS';

interface PerubahanViewProps {
  items: RiwayatPerubahanItem[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  retensiHari: number;
  hariIniWib: string;
  batasMulaiWib: string;
  dari: string;
  sampai: string;
  aksi: 'ALL' | AksiPerubahanKelola;
  queryText: string;
  ringkasan: RingkasanPerubahanPeriode;
  ringkasanPerHari: RingkasanPerubahanHari[];
  onChangeRentang: (dari: string, sampai: string) => void;
  onChangeAksi: (aksi: 'ALL' | AksiPerubahanKelola) => void;
  onChangeQueryText: (q: string) => void;
  onResetFilter: () => void;
  onMuatUlang: () => void;
  onMuatLebihBanyak: () => void;
  onKembaliKelola: () => void;
  onLihatBerkas: (berkasLabel: string) => void;
  onBukaPerbandingan: (
    item: RiwayatPerubahanItem,
    options?: { newerChangeCount?: number; startInUndoConfirm?: boolean }
  ) => void;
}

const AKSI_META: Record<
  AksiPerubahanKelola,
  {
    badge: string;
    badgeClass: string;
    dotClass: string;
    borderClass: string;
  }
> = {
  TAMBAH: {
    badge: 'Ditambah',
    badgeClass:
      'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-400/30',
    dotClass: 'bg-emerald-500 ring-emerald-100 dark:ring-emerald-950',
    borderClass: 'border-l-emerald-500/75',
  },
  UBAH: {
    badge: 'Diubah',
    badgeClass:
      'bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 border-blue-200/80 dark:border-blue-400/30',
    dotClass: 'bg-brand-blue ring-blue-100 dark:ring-blue-950',
    borderClass: 'border-l-brand-blue/75',
  },
  HAPUS: {
    badge: 'Dihapus',
    badgeClass:
      'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-400/30',
    dotClass: 'bg-rose-500 ring-rose-100 dark:ring-rose-950',
    borderClass: 'border-l-rose-500/75',
  },
};

function labelRelatifHari(tanggalISO: string, hariIniWib: string, kemarinWib: string): string | null {
  if (tanggalISO === hariIniWib) return 'Hari Ini';
  if (tanggalISO === kemarinWib) return 'Kemarin';
  return null;
}

function renderInlineDiffRingkas(item: RiwayatPerubahanItem) {
  const fields = item.detailPerubahan?.fields ?? [];
  if (item.aksi === 'UBAH' && fields.length > 0) {
    const shown = fields.slice(0, 3);
    const sisa = fields.length - shown.length;
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {shown.map((f, idx) => (
          <span
            key={`${item.id}-${f.field}-${idx}`}
            className="inline-flex flex-wrap items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#0D1426] border border-slate-200/70 dark:border-slate-800 max-w-full"
          >
            <span className="font-bold text-slate-500 dark:text-slate-400 text-[11px]">
              {`${f.label}:`}
            </span>
            <span className="text-slate-400 line-through truncate max-w-[140px]">
              {f.lama || '-'}
            </span>
            <span className="text-slate-400" aria-hidden="true">
              →
            </span>
            <span className="font-semibold text-slate-900 dark:text-sky-200 truncate max-w-[180px]">
              {f.baru || '-'}
            </span>
          </span>
        ))}
        {sisa > 0 && (
          <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
            {`+${sisa} kolom lainnya`}
          </span>
        )}
      </div>
    );
  }

  const ringkasanEntries = item.detailPerubahan?.ringkasan
    ? Object.entries(item.detailPerubahan.ringkasan).slice(0, 4)
    : [];
  if (ringkasanEntries.length > 0) {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {ringkasanEntries.map(([label, val]) => (
          <span
            key={label}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#0D1426] border border-slate-200/70 dark:border-slate-800"
          >
            <span className="text-[11px] font-semibold text-slate-400">{`${label}:`}</span>
            <span className="font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[180px]">
              {val}
            </span>
          </span>
        ))}
      </div>
    );
  }

  if (item.keterangan) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {item.aksi === 'UBAH' ? labelModeUbah(item.detailPerubahan?.mode) : item.keterangan}
      </p>
    );
  }

  return null;
}

export default function PerubahanView({
  items,
  total,
  hasMore,
  loading,
  loadingMore,
  retensiHari,
  hariIniWib,
  batasMulaiWib,
  dari,
  sampai,
  aksi,
  queryText,
  ringkasan,
  ringkasanPerHari,
  onChangeRentang,
  onChangeAksi,
  onChangeQueryText,
  onResetFilter,
  onMuatUlang,
  onMuatLebihBanyak,
  onKembaliKelola,
  onLihatBerkas,
  onBukaPerbandingan,
}: PerubahanViewProps) {
  const [modeTampilan, setModeTampilan] = useState<ModeTampilanHistory>('PER_BERKAS');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const kemarinWib = useMemo(() => {
    const d = new Date(`${hariIniWib}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return geserHariWibISO(-1);
    const shifted = new Date(d.getTime() - 86_400_000);
    return shifted.toISOString().slice(0, 10);
  }, [hariIniWib]);

  const tigaHariMulaiWib = useMemo(() => {
    const d = new Date(`${hariIniWib}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return geserHariWibISO(-2);
    const shifted = new Date(d.getTime() - 2 * 86_400_000);
    const iso = shifted.toISOString().slice(0, 10);
    return iso < batasMulaiWib ? batasMulaiWib : iso;
  }, [hariIniWib, batasMulaiWib]);

  const presetAktif = useMemo(() => {
    if (dari === hariIniWib && sampai === hariIniWib) return 'HARI_INI';
    if (dari === kemarinWib && sampai === kemarinWib) return 'KEMARIN';
    if (dari === tigaHariMulaiWib && sampai === hariIniWib) return '3_HARI';
    if (dari === batasMulaiWib && sampai === hariIniWib) return '7_HARI';
    return 'KUSTOM';
  }, [dari, sampai, hariIniWib, kemarinWib, tigaHariMulaiWib, batasMulaiWib]);

  const ringkasanHariMap = useMemo(() => {
    const map = new Map<string, RingkasanPerubahanHari>();
    for (const r of ringkasanPerHari) {
      map.set(r.tanggalWib, r);
    }
    return map;
  }, [ringkasanPerHari]);

  const grupPerHari = useMemo(() => {
    const order: string[] = [];
    const map = new Map<string, RiwayatPerubahanItem[]>();
    for (const item of items) {
      const key = item.tanggalWib || '-';
      if (!map.has(key)) {
        map.set(key, []);
        order.push(key);
      }
      map.get(key)!.push(item);
    }

    return order.map((tanggalWib) => {
      const dayItems = map.get(tanggalWib) || [];
      // Kelompokkan per berkasId dalam hari tersebut (urut berdasarkan aktivitas terakhir)
      const berkasOrder: string[] = [];
      const berkasMap = new Map<string, RiwayatPerubahanItem[]>();
      for (const it of dayItems) {
        const bKey = it.berkasId || String(it.id);
        if (!berkasMap.has(bKey)) {
          berkasMap.set(bKey, []);
          berkasOrder.push(bKey);
        }
        berkasMap.get(bKey)!.push(it);
      }

      const berkasGroups = berkasOrder.map((berkasId) => {
        const entries = berkasMap.get(berkasId) || [];
        const latest = entries[0];
        const totalHariIni = Math.max(latest?.jumlahPerubahanHariIni ?? 1, entries.length);
        return {
          groupKey: `${tanggalWib}::${berkasId}`,
          berkasId,
          latest,
          entries,
          totalHariIni,
        };
      });

      // Peta indeks urut per item untuk badge "Perubahan ke-X/Y" pada mode Kronologis
      const stepRankById = new Map<number, { urutanKe: number; totalHari: number; newerCount: number }>();
      for (const bg of berkasGroups) {
        bg.entries.forEach((entry, idx) => {
          // entries urut terbaru -> terlama, jadi idx=0 adalah perubahan terbaru (terbesar)
          stepRankById.set(entry.id, {
            urutanKe: Math.max(1, bg.totalHariIni - idx),
            totalHari: bg.totalHariIni,
            newerCount: idx,
          });
        });
      }

      return {
        tanggalWib,
        items: dayItems,
        berkasGroups,
        stepRankById,
        summary: ringkasanHariMap.get(tanggalWib),
      };
    });
  }, [items, ringkasanHariMap]);

  const adaFilterAktif =
    presetAktif !== '7_HARI' || aksi !== 'ALL' || queryText.trim().length > 0;

  const toggleExpand = (groupKey: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  return (
    <div id="view-perubahan" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <button
          type="button"
          onClick={onKembaliKelola}
          className="text-[13px] font-semibold text-brand-blue hover:underline w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue rounded-md"
        >
          ← Kembali ke Kelola Berkas
        </button>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-500/12 border border-amber-200/80 dark:border-amber-400/25 text-[11.5px] font-semibold text-amber-800 dark:text-amber-300 w-fit">
          <svg
            className="w-3.5 h-3.5 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2.1"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span>{`Retensi otomatis ${retensiHari} hari terakhir (WIB) · Lebih lama dihapus otomatis`}</span>
        </div>
      </div>

      {/* Header & Filter Panel */}
      <section className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-4 sm:p-6 shadow-card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div>
            <h1 className="text-[19px] sm:text-[21px] font-extrabold text-slate-900 dark:text-white tracking-tight">
              History Perubahan Harian
            </h1>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">
              Ringkasan tambah, ubah, dan hapus berkas dari <em>Kelola Berkas</em>. Klik{' '}
              <strong>Bandingkan</strong> untuk melihat data sebelum vs sesudah atau{' '}
              <strong>Undo</strong> untuk mengembalikan ke kondisi sebelumnya.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Switch Mode Tampilan: Per Berkas (default) vs Urutan Waktu */}
            <div
              role="group"
              aria-label="Mode tampilan history"
              className="inline-flex items-center p-0.5 rounded-xl bg-[#F4F7FB] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60"
            >
              <button
                type="button"
                onClick={() => setModeTampilan('PER_BERKAS')}
                className={`h-8 px-3 rounded-[9px] text-xs font-bold transition-smooth ${
                  modeTampilan === 'PER_BERKAS'
                    ? 'bg-white dark:bg-brand-blue text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Per Berkas
              </button>
              <button
                type="button"
                onClick={() => setModeTampilan('KRONOLOGIS')}
                className={`h-8 px-3 rounded-[9px] text-xs font-bold transition-smooth ${
                  modeTampilan === 'KRONOLOGIS'
                    ? 'bg-white dark:bg-brand-blue text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Urutan Waktu
              </button>
            </div>

            <button
              type="button"
              onClick={onMuatUlang}
              disabled={loading}
              className="h-9 px-3.5 rounded-xl bg-[#F4F7FB] dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 transition-smooth disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
            >
              <svg
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2.2"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {/* 4 Kartu KPI Ringkasan Periode */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => onChangeAksi('ALL')}
            className={`text-left rounded-2xl p-3.5 sm:p-4 border transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
              aksi === 'ALL'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100 shadow-sm'
                : 'bg-[#F7F9FC] dark:bg-[#162038] border-slate-200/70 dark:border-slate-700/60 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            <span
              className={`block text-[11px] font-bold uppercase tracking-wider ${
                aksi === 'ALL'
                  ? 'text-slate-300 dark:text-slate-600'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Total Perubahan
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-extrabold tabular-nums">
                {ringkasan.total.toLocaleString('id-ID')}
              </span>
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  aksi === 'ALL'
                    ? 'text-slate-300 dark:text-slate-600'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {`(${ringkasan.berkasUnik.toLocaleString('id-ID')} berkas)`}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeAksi(aksi === 'TAMBAH' ? 'ALL' : 'TAMBAH')}
            className={`text-left rounded-2xl p-3.5 sm:p-4 border transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              aksi === 'TAMBAH'
                ? 'bg-emerald-50 dark:bg-emerald-500/20 border-emerald-400 dark:border-emerald-400/60 ring-2 ring-emerald-400/40'
                : 'bg-[#F7F9FC] dark:bg-[#162038] border-slate-200/70 dark:border-slate-700/60 hover:border-emerald-300 dark:hover:border-emerald-500/40'
            }`}
          >
            <span className="block text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Berkas Ditambah
            </span>
            <span className="block text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-1">
              {`+${ringkasan.ditambah.toLocaleString('id-ID')}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeAksi(aksi === 'UBAH' ? 'ALL' : 'UBAH')}
            className={`text-left rounded-2xl p-3.5 sm:p-4 border transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
              aksi === 'UBAH'
                ? 'bg-blue-50 dark:bg-blue-500/20 border-brand-blue dark:border-sky-400/60 ring-2 ring-brand-blue/35'
                : 'bg-[#F7F9FC] dark:bg-[#162038] border-slate-200/70 dark:border-slate-700/60 hover:border-blue-300 dark:hover:border-sky-500/40'
            }`}
          >
            <span className="block text-[11px] font-bold uppercase tracking-wider text-brand-blue dark:text-sky-300">
              Berkas Diubah
            </span>
            <span className="block text-2xl font-extrabold text-brand-blue dark:text-sky-300 tabular-nums mt-1">
              {ringkasan.diubah.toLocaleString('id-ID')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeAksi(aksi === 'HAPUS' ? 'ALL' : 'HAPUS')}
            className={`text-left rounded-2xl p-3.5 sm:p-4 border transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
              aksi === 'HAPUS'
                ? 'bg-rose-50 dark:bg-rose-500/20 border-rose-400 dark:border-rose-400/60 ring-2 ring-rose-400/35'
                : 'bg-[#F7F9FC] dark:bg-[#162038] border-slate-200/70 dark:border-slate-700/60 hover:border-rose-300 dark:hover:border-rose-500/40'
            }`}
          >
            <span className="block text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
              Berkas Dihapus
            </span>
            <span className="block text-2xl font-extrabold text-rose-700 dark:text-rose-300 tabular-nums mt-1">
              {ringkasan.dihapus.toLocaleString('id-ID')}
            </span>
          </button>
        </div>

        {/* Bar Filter Tanggal & Pencarian */}
        <div className="pt-1 flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'HARI_INI', label: 'Hari Ini', d: hariIniWib, s: hariIniWib },
                { id: 'KEMARIN', label: 'Kemarin', d: kemarinWib, s: kemarinWib },
                { id: '3_HARI', label: '3 Hari', d: tigaHariMulaiWib, s: hariIniWib },
                { id: '7_HARI', label: '7 Hari', d: batasMulaiWib, s: hariIniWib },
              ] as const
            ).map((preset) => {
              const aktif = presetAktif === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeRentang(preset.d, preset.s)}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
                    aktif
                      ? 'bg-brand-blue text-white border-brand-blue shadow-xs'
                      : 'bg-[#F7F9FC] dark:bg-[#162038] text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}

            <div className="flex items-center gap-1.5 ml-0 sm:ml-1">
              <label className="sr-only" htmlFor="perubahan-tgl-dari">
                Tanggal mulai
              </label>
              <input
                id="perubahan-tgl-dari"
                type="date"
                value={dari}
                min={batasMulaiWib}
                max={hariIniWib}
                onChange={(e) => {
                  const next = e.target.value;
                  if (!next) return;
                  onChangeRentang(next, next > sampai ? next : sampai);
                }}
                className="h-9 px-2.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue"
              />
              <span className="text-xs text-slate-400 font-semibold">s.d.</span>
              <label className="sr-only" htmlFor="perubahan-tgl-sampai">
                Tanggal akhir
              </label>
              <input
                id="perubahan-tgl-sampai"
                type="date"
                value={sampai}
                min={batasMulaiWib}
                max={hariIniWib}
                onChange={(e) => {
                  const next = e.target.value;
                  if (!next) return;
                  onChangeRentang(next < dari ? next : dari, next);
                }}
                className="h-9 px-2.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 xl:min-w-[340px]">
            <div className="relative flex-1">
              <svg
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="m20 20-3.5-3.5" />
              </svg>
              <input
                id="input-cari-perubahan"
                type="search"
                value={queryText}
                onChange={(e) => onChangeQueryText(e.target.value)}
                placeholder="Cari no. berkas, pemohon, desa, posisi..."
                aria-label="Cari riwayat perubahan"
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 text-xs font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-brand-blue"
              />
            </div>

            {adaFilterAktif && (
              <button
                type="button"
                onClick={onResetFilter}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-smooth whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
              >
                Reset Filter
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Daftar Timeline Per Hari */}
      {loading && items.length === 0 ? (
        <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-6 shadow-card space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 rounded-2xl bg-slate-100/80 dark:bg-slate-800/50 animate-pulse"
            />
          ))}
        </div>
      ) : grupPerHari.length === 0 ? (
        <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-10 shadow-card text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 mx-auto flex items-center justify-center">
            <svg
              className="w-6 h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
              />
            </svg>
          </div>
          <p className="text-[15px] font-bold text-slate-800 dark:text-slate-100">
            Belum ada catatan perubahan pada periode ini
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Setiap kali Admin menambah, mengubah posisi/tanggal/data, atau menghapus berkas di
            halaman <strong>Kelola Berkas</strong>, riwayatnya otomatis muncul di sini (maksimal{' '}
            {retensiHari} hari terakhir).
          </p>
          {adaFilterAktif && (
            <button
              type="button"
              onClick={onResetFilter}
              className="mt-2 px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-semibold shadow-blue-glow transition-smooth"
            >
              Tampilkan Semua (7 Hari Terakhir)
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {grupPerHari.map((grup) => {
            const relLabel = labelRelatifHari(grup.tanggalWib, hariIniWib, kemarinWib);
            const sum = grup.summary;

            return (
              <section
                key={grup.tanggalWib}
                className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-4 sm:p-6 shadow-card space-y-3.5"
              >
                {/* Header Grup Hari */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] sm:text-[16px] font-extrabold text-slate-900 dark:text-white">
                      {formatTanggalLengkapWib(grup.tanggalWib)}
                    </h2>
                    {relLabel && (
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 text-[10.5px] font-bold text-brand-blue dark:text-sky-300">
                        {relLabel}
                      </span>
                    )}
                    {sum && (
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {`· ${sum.berkasUnik.toLocaleString('id-ID')} berkas · ${sum.total.toLocaleString(
                          'id-ID'
                        )}× perubahan`}
                      </span>
                    )}
                  </div>

                  {sum && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold tabular-nums">
                      {sum.ditambah > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-400/25">
                          {`+${sum.ditambah.toLocaleString('id-ID')} Tambah`}
                        </span>
                      )}
                      {sum.diubah > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 border border-blue-200/70 dark:border-blue-400/25">
                          {`${sum.diubah.toLocaleString('id-ID')} Ubah`}
                        </span>
                      )}
                      {sum.dihapus > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-400/25">
                          {`${sum.dihapus.toLocaleString('id-ID')} Hapus`}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* MODE 1: RINGKAS PER BERKAS (Default — tidak membingungkan) */}
                {modeTampilan === 'PER_BERKAS' ? (
                  <div className="space-y-3">
                    {grup.berkasGroups.map((bg) => {
                      const latest = bg.latest;
                      if (!latest) return null;
                      const meta = AKSI_META[latest.aksi] ?? AKSI_META.UBAH;
                      const isExpanded = Boolean(expandedGroups[bg.groupKey]);
                      const hasMultiple = bg.entries.length > 1;
                      const alreadyUndone = Boolean(latest.detailPerubahan.undoneAtISO);

                      return (
                        <article
                          key={bg.groupKey}
                          className={`rounded-2xl bg-[#F8FAFD] dark:bg-[#131C33]/85 border border-slate-200/75 dark:border-slate-700/60 border-l-4 ${meta.borderClass} p-3.5 sm:p-4 space-y-2.5`}
                        >
                          {/* Baris Identitas Berkas & Counter Hari Ini */}
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                                {meta.badge}
                              </span>

                              <span className="text-[14px] font-extrabold text-slate-900 dark:text-white tabular-nums">
                                {latest.berkasLabel}
                              </span>

                              {latest.namaPemohon && (
                                <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[260px] sm:max-w-[340px]">
                                  {`· ${latest.namaPemohon}`}
                                </span>
                              )}

                              {latest.wilayah && latest.wilayah !== '-' && (
                                <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                                  {`(${latest.wilayah})`}
                                </span>
                              )}

                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums border ${
                                  bg.totalHariIni > 1
                                    ? 'bg-indigo-50 dark:bg-indigo-500/18 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-400/30'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/70'
                                }`}
                              >
                                {`${bg.totalHariIni}× diubah hari ini`}
                              </span>

                              {latest.detailPerubahan.isUndo && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-400/30 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                                  Hasil Undo
                                </span>
                              )}

                              {alreadyUndone && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 text-[10.5px] font-bold">
                                  {`Sudah di-Undo (${formatJamWib(
                                    latest.detailPerubahan.undoneAtISO!
                                  )})`}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 text-[11.5px] text-slate-500 dark:text-slate-400 shrink-0">
                              <span className="font-semibold tabular-nums">
                                {hasMultiple ? `Terakhir ${latest.jamWib}` : latest.jamWib}
                              </span>
                              <span>·</span>
                              <span className="font-semibold text-slate-600 dark:text-slate-300">
                                {latest.diubahOleh}
                              </span>
                            </div>
                          </div>

                          {/* Ringkasan Perubahan Terbaru */}
                          {renderInlineDiffRingkas(latest)}

                          {/* Bar Tombol Aksi */}
                          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 dark:border-slate-700/50">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onBukaPerbandingan(latest, {
                                    newerChangeCount: 0,
                                    startInUndoConfirm: false,
                                  })
                                }
                                className="h-8 px-3 rounded-lg bg-white dark:bg-[#10172A] hover:bg-blue-50 dark:hover:bg-blue-500/15 border border-slate-200 dark:border-slate-700 text-[11.5px] font-bold text-slate-700 dark:text-slate-200 hover:text-brand-blue dark:hover:text-sky-300 inline-flex items-center gap-1.5 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                              >
                                <svg
                                  className="w-3.5 h-3.5"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  aria-hidden="true"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                                  />
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                                  />
                                </svg>
                                <span>Lihat Perbandingan</span>
                              </button>

                              {latest.bisaUndo ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onBukaPerbandingan(latest, {
                                      newerChangeCount: 0,
                                      startInUndoConfirm: true,
                                    })
                                  }
                                  className="h-8 px-3 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200/90 dark:border-amber-400/35 text-[11.5px] font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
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
                                  <span>{hasMultiple ? 'Undo Terakhir' : 'Undo'}</span>
                                </button>
                              ) : !alreadyUndone ? (
                                <span
                                  title="Undo hanya tersedia untuk perubahan baru yang memiliki snapshot lengkap"
                                  className="h-8 px-2.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-400 inline-flex items-center cursor-not-allowed"
                                >
                                  Undo tidak tersedia
                                </span>
                              ) : null}

                              {latest.aksi !== 'HAPUS' && (
                                <button
                                  type="button"
                                  onClick={() => onLihatBerkas(latest.berkasLabel)}
                                  className="h-8 px-2.5 rounded-lg text-[11.5px] font-bold text-brand-blue dark:text-sky-300 hover:bg-blue-50/80 dark:hover:bg-blue-500/15 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                                >
                                  Lihat Berkas →
                                </button>
                              )}
                            </div>

                            {hasMultiple && (
                              <button
                                type="button"
                                onClick={() => toggleExpand(bg.groupKey)}
                                aria-expanded={isExpanded}
                                className="h-8 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-[11.5px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                              >
                                <span>
                                  {isExpanded
                                    ? 'Sembunyikan Rincian'
                                    : `Lihat ${bg.entries.length} Riwayat Hari Ini`}
                                </span>
                                <svg
                                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                    isExpanded ? 'rotate-180' : ''
                                  }`}
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth="2.2"
                                  aria-hidden="true"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M19 9l-7 7-7-7"
                                  />
                                </svg>
                              </button>
                            )}
                          </div>

                          {/* Sub-Timeline Rincian Per Berkas (Accordion) */}
                          {hasMultiple && isExpanded && (
                            <div className="mt-1 rounded-xl bg-white dark:bg-[#0D1426] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
                              {bg.entries.map((sub, idx) => {
                                const subMeta = AKSI_META[sub.aksi] ?? AKSI_META.UBAH;
                                const stepNum = Math.max(1, bg.totalHariIni - idx);
                                const subUndone = Boolean(sub.detailPerubahan.undoneAtISO);

                                return (
                                  <div
                                    key={sub.id}
                                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10.5px] font-extrabold text-slate-600 dark:text-slate-300 tabular-nums">
                                          {`#${stepNum}`}
                                        </span>
                                        <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                          {sub.jamWib}
                                        </span>
                                        <span
                                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${subMeta.badgeClass}`}
                                        >
                                          {subMeta.badge}
                                        </span>
                                        {sub.aksi === 'UBAH' && (
                                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                            {labelModeUbah(sub.detailPerubahan.mode)}
                                          </span>
                                        )}
                                        {sub.detailPerubahan.isUndo && (
                                          <span className="px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                                            Undo
                                          </span>
                                        )}
                                        {subUndone && (
                                          <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-bold">
                                            Sudah di-Undo
                                          </span>
                                        )}
                                        <span className="text-[11px] text-slate-400">
                                          {`· oleh ${sub.diubahOleh}`}
                                        </span>
                                      </div>
                                      {renderInlineDiffRingkas(sub)}
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onBukaPerbandingan(sub, {
                                            newerChangeCount: idx,
                                            startInUndoConfirm: false,
                                          })
                                        }
                                        className="h-7 px-2.5 rounded-lg bg-[#F4F7FB] dark:bg-[#162038] hover:bg-blue-50 dark:hover:bg-blue-500/15 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition-smooth"
                                      >
                                        Bandingkan
                                      </button>
                                      {sub.bisaUndo && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onBukaPerbandingan(sub, {
                                              newerChangeCount: idx,
                                              startInUndoConfirm: true,
                                            })
                                          }
                                          className="h-7 px-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-400/30 text-[11px] font-bold text-amber-800 dark:text-amber-300 transition-smooth"
                                        >
                                          Undo
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  /* MODE 2: URUTAN WAKTU KRONOLOGIS */
                  <div className="space-y-3">
                    {grup.items.map((item) => {
                      const meta = AKSI_META[item.aksi] ?? AKSI_META.UBAH;
                      const rank = grup.stepRankById.get(item.id);
                      const alreadyUndone = Boolean(item.detailPerubahan.undoneAtISO);

                      return (
                        <article
                          key={item.id}
                          className={`rounded-2xl bg-[#F8FAFD] dark:bg-[#131C33]/85 border border-slate-200/75 dark:border-slate-700/60 border-l-4 ${meta.borderClass} p-3.5 sm:p-4 space-y-2.5`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                                {meta.badge}
                              </span>

                              {item.aksi === 'UBAH' && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                                  {labelModeUbah(item.detailPerubahan.mode)}
                                </span>
                              )}

                              <span className="text-[13.5px] font-extrabold text-slate-900 dark:text-white tabular-nums">
                                {item.berkasLabel}
                              </span>

                              {item.namaPemohon && (
                                <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[240px]">
                                  {`· ${item.namaPemohon}`}
                                </span>
                              )}

                              {rank && (
                                <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-bold tabular-nums">
                                  {rank.totalHari > 1
                                    ? `Ke-${rank.urutanKe}/${rank.totalHari} hari ini`
                                    : '1× hari ini'}
                                </span>
                              )}

                              {item.detailPerubahan.isUndo && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                                  Hasil Undo
                                </span>
                              )}

                              {alreadyUndone && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 text-[10.5px] font-bold">
                                  Sudah di-Undo
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0 text-[11.5px] text-slate-500 dark:text-slate-400">
                              <span className="font-semibold tabular-nums">{item.jamWib}</span>
                              <span>·</span>
                              <span className="font-semibold text-slate-600 dark:text-slate-300">
                                {item.diubahOleh}
                              </span>
                            </div>
                          </div>

                          {renderInlineDiffRingkas(item)}

                          <div className="pt-1 flex flex-wrap items-center gap-1.5 border-t border-slate-200/60 dark:border-slate-700/50">
                            <button
                              type="button"
                              onClick={() =>
                                onBukaPerbandingan(item, {
                                  newerChangeCount: rank?.newerCount ?? 0,
                                  startInUndoConfirm: false,
                                })
                              }
                              className="h-8 px-3 rounded-lg bg-white dark:bg-[#10172A] hover:bg-blue-50 dark:hover:bg-blue-500/15 border border-slate-200 dark:border-slate-700 text-[11.5px] font-bold text-slate-700 dark:text-slate-200 transition-smooth"
                            >
                              Lihat Perbandingan
                            </button>
                            {item.bisaUndo && (
                              <button
                                type="button"
                                onClick={() =>
                                  onBukaPerbandingan(item, {
                                    newerChangeCount: rank?.newerCount ?? 0,
                                    startInUndoConfirm: true,
                                  })
                                }
                                className="h-8 px-3 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-400/35 text-[11.5px] font-bold text-amber-800 dark:text-amber-300 transition-smooth"
                              >
                                Undo
                              </button>
                            )}
                            {item.aksi !== 'HAPUS' && (
                              <button
                                type="button"
                                onClick={() => onLihatBerkas(item.berkasLabel)}
                                className="h-8 px-2.5 rounded-lg text-[11.5px] font-bold text-brand-blue dark:text-sky-300 hover:bg-blue-50/80 dark:hover:bg-blue-500/15 transition-smooth"
                              >
                                Lihat Berkas →
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium tabular-nums">
              {`Menampilkan ${items.length.toLocaleString('id-ID')} dari ${total.toLocaleString(
                'id-ID'
              )} catatan perubahan`}
            </span>
            {hasMore && (
              <button
                type="button"
                onClick={onMuatLebihBanyak}
                disabled={loadingMore}
                className="h-9 px-4 rounded-xl bg-white dark:bg-[#10172A] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 transition-smooth disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
              >
                {loadingMore ? 'Memuat...' : 'Muat Lebih Banyak'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
