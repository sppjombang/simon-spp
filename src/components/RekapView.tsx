'use client';

import React, { useMemo, useState } from 'react';
import {
  PinRowButton,
  StickyPinnedDock,
  type StickyPinnedItem,
} from '@/components/PinControls';
import WaRekapModal, { type ModeWaRekap } from '@/components/WaRekapModal';
import {
  eksporRekapMultiSheet,
  formatPersen,
  hitungRekapOpname,
} from '@/lib/berkas-engine';
import { urutkanDenganPin, usePinDaftar } from '@/lib/pin-store';
import type { BerkasRecord } from '@/types/simon';

interface RekapViewProps {
  daftarBerkas: BerkasRecord[];
  onKembaliPantau: () => void;
  onLihatBerkasPU: (namaPU: string) => void;
  onLihatBerkasPG: (namaPG: string) => void;
  onLihatBerkasPermohonan: (permohonan: string) => void;
  onLihatBerkasWilayah: (kecamatan: string, desa?: string) => void;
  onBukaPetaWilayah?: (kecamatan?: string, desa?: string) => void;
  onLihatTahapan: (kodeTahapan: string) => void;
  onToast: (msg: string) => void;
}

type TabRekap = 'PU' | 'PG' | 'PERMOHONAN' | 'WILAYAH';

export default function RekapView({
  daftarBerkas,
  onKembaliPantau,
  onLihatBerkasPU,
  onLihatBerkasPG,
  onLihatBerkasPermohonan,
  onLihatBerkasWilayah,
  onBukaPetaWilayah,
  onLihatTahapan,
  onToast,
}: RekapViewProps) {
  const [tabAktif, setTabAktif] = useState<TabRekap>('PU');
  const [modeWilayah, setModeWilayah] = useState<'KECAMATAN' | 'DESA'>('KECAMATAN');
  const [expandedKec, setExpandedKec] = useState<string | null>(null);
  const [tampilSemuaDesa, setTampilSemuaDesa] = useState(false);
  const [cari, setCari] = useState('');
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waModalMode, setWaModalMode] = useState<ModeWaRekap>('PU');
  const [waPetugasTunggal, setWaPetugasTunggal] = useState<string | null>(null);

  const rekap = useMemo(() => hitungRekapOpname(daftarBerkas), [daftarBerkas]);
  const q = cari.trim().toLowerCase();

  const pinPU = usePinDaftar('rekap_pu');
  const pinPG = usePinDaftar('rekap_pg');
  const pinPerm = usePinDaftar('rekap_permohonan');
  const pinKec = usePinDaftar('rekap_kecamatan');
  const pinDesa = usePinDaftar('rekap_desa');

  const keyDesa = (kecamatan: string, desa: string) => `${kecamatan}::${desa}`;

  const puTampil = useMemo(() => {
    const filtered = !q
      ? rekap.rekapPU
      : rekap.rekapPU.filter((r) => r.nama.toLowerCase().includes(q));
    return urutkanDenganPin(filtered, (r) => r.nama, pinPU.pinnedIds);
  }, [rekap.rekapPU, q, pinPU.pinnedIds]);

  const pgTampil = useMemo(() => {
    const filtered = !q
      ? rekap.rekapPG
      : rekap.rekapPG.filter((r) => r.nama.toLowerCase().includes(q));
    return urutkanDenganPin(filtered, (r) => r.nama, pinPG.pinnedIds);
  }, [rekap.rekapPG, q, pinPG.pinnedIds]);

  const permTampil = useMemo(() => {
    const filtered = !q
      ? rekap.rekapPermohonan
      : rekap.rekapPermohonan.filter((r) => r.permohonan.toLowerCase().includes(q));
    return urutkanDenganPin(filtered, (r) => r.permohonan, pinPerm.pinnedIds);
  }, [rekap.rekapPermohonan, q, pinPerm.pinnedIds]);

  const kecTampil = useMemo(() => {
    const filtered = !q
      ? rekap.rekapKecamatan
      : rekap.rekapKecamatan.filter(
          (k) =>
            k.kecamatan.toLowerCase().includes(q) ||
            k.desaList.some((d) => d.desa.toLowerCase().includes(q))
        );
    return urutkanDenganPin(filtered, (k) => k.kecamatan, pinKec.pinnedIds);
  }, [rekap.rekapKecamatan, q, pinKec.pinnedIds]);

  const desaTampil = useMemo(() => {
    const filtered = !q
      ? rekap.rekapDesa
      : rekap.rekapDesa.filter(
          (d) => d.desa.toLowerCase().includes(q) || d.kecamatan.toLowerCase().includes(q)
        );
    return urutkanDenganPin(filtered, (d) => keyDesa(d.kecamatan, d.desa), pinDesa.pinnedIds);
  }, [rekap.rekapDesa, q, pinDesa.pinnedIds]);

  const pinnedPuDock = useMemo<StickyPinnedItem[]>(
    () =>
      puTampil
        .filter((r) => pinPU.isPinned(r.nama))
        .map((r) => ({
          id: r.nama,
          judul: r.nama,
          subjudul: `Total ${r.total} • Belum Tuntas ${r.aktif} • Progres ${formatPersen(r.selesai, r.total)}`,
          badgeText: `Belum Setor: ${r.belumSetor}`,
          badgeClass:
            r.belumSetor > 0
              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/70',
          metaKanan: r.tunggakanBatas > 0 ? `>10 hr: ${r.tunggakanBatas}` : undefined,
          onClick: () => onLihatBerkasPU(r.nama),
        })),
    [puTampil, pinPU, onLihatBerkasPU]
  );

  const pinnedPgDock = useMemo<StickyPinnedItem[]>(
    () =>
      pgTampil
        .filter((r) => pinPG.isPinned(r.nama))
        .map((r) => ({
          id: r.nama,
          judul: r.nama,
          subjudul: `Total ${r.total} • Belum Tuntas ${r.aktif} • Progres ${formatPersen(r.selesai, r.total)}`,
          badgeText: `Belum Korsub: ${r.belumSetor}`,
          badgeClass:
            r.belumSetor > 0
              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/70',
          metaKanan: r.tunggakanBatas > 0 ? `>4 hr: ${r.tunggakanBatas}` : undefined,
          onClick: () => onLihatBerkasPG(r.nama),
        })),
    [pgTampil, pinPG, onLihatBerkasPG]
  );

  const pinnedPermDock = useMemo<StickyPinnedItem[]>(
    () =>
      permTampil
        .filter((r) => pinPerm.isPinned(r.permohonan))
        .map((r) => ({
          id: r.permohonan,
          judul: r.permohonan,
          subjudul: `Total ${r.total} • Selesai ${r.selesai} • Progres ${formatPersen(r.selesai, r.total)}`,
          badgeText: `Belum Tuntas: ${r.aktif}`,
          badgeClass:
            r.aktif > 0
              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-400/30',
          metaKanan: r.lebih14 > 0 ? `>14 hr: ${r.lebih14}` : undefined,
          onClick: () => onLihatBerkasPermohonan(r.permohonan),
        })),
    [permTampil, pinPerm, onLihatBerkasPermohonan]
  );

  const pinnedKecDock = useMemo<StickyPinnedItem[]>(
    () =>
      kecTampil
        .filter((k) => pinKec.isPinned(k.kecamatan))
        .map((k) => ({
          id: k.kecamatan,
          judul: `Kec. ${k.kecamatan}`,
          subjudul: `${k.jumlahDesa} desa • Total ${k.total} • Belum Tuntas ${k.aktif}`,
          badgeText: `Belum Setor PU: ${k.belumSetorPU}`,
          badgeClass:
            k.belumSetorPU > 0
              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/70',
          metaKanan: formatPersen(k.selesai, k.total),
          onClick: () => onLihatBerkasWilayah(k.kecamatan),
        })),
    [kecTampil, pinKec, onLihatBerkasWilayah]
  );

  const pinnedDesaDock = useMemo<StickyPinnedItem[]>(
    () =>
      desaTampil
        .filter((d) => pinDesa.isPinned(keyDesa(d.kecamatan, d.desa)))
        .map((d) => ({
          id: keyDesa(d.kecamatan, d.desa),
          judul: `${d.desa} (Kec. ${d.kecamatan})`,
          subjudul: `Total ${d.total} • Belum Tuntas ${d.aktif}`,
          badgeText: `Belum Setor PU: ${d.belumSetorPU}`,
          badgeClass:
            d.belumSetorPU > 0
              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/70',
          metaKanan: formatPersen(d.selesai, d.total),
          onClick: () => onLihatBerkasWilayah(d.kecamatan, d.desa),
        })),
    [desaTampil, pinDesa, onLihatBerkasWilayah]
  );

  const top3KecamatanPrioritas = useMemo(
    () => rekap.rekapKecamatan.filter((k) => k.belumSetorPU > 0 || k.aktif > 0).slice(0, 3),
    [rekap.rekapKecamatan]
  );

  const totalBelumSetorWilayah = useMemo(
    () => rekap.rekapKecamatan.reduce((acc, k) => acc + k.belumSetorPU, 0),
    [rekap.rekapKecamatan]
  );

  const totalTunggakanPU10 = rekap.rekapPU.reduce((acc, r) => acc + r.tunggakanBatas, 0);
  const totalTunggakanPG4 = rekap.rekapPG.reduce((acc, r) => acc + r.tunggakanBatas, 0);

  const bukaModalWA = (mode: ModeWaRekap, petugasTunggal: string | null = null) => {
    setWaModalMode(mode);
    setWaPetugasTunggal(petugasTunggal);
    setWaModalOpen(true);
  };

  const bottleneckCards = [
    {
      kode: 'BELUM_SETOR_PU',
      judul: '1. SPK & Pengukuran (PU)',
      nilai: rekap.belumSetorPU,
      sub: 'Sudah terbit SPK, belum setor hasil ukur',
      toneBg: 'bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-400/30 hover:border-amber-400 dark:hover:border-amber-400/60',
      toneVal: 'text-amber-700 dark:text-amber-300',
      toneDot: 'bg-amber-500',
    },
    {
      kode: 'PROSES_PG',
      judul: '2. Pemetaan (PG)',
      nilai: rekap.prosesPG,
      sub: 'Proses pemetaan bidang & entry SU oleh PG',
      toneBg: 'bg-cyan-50 dark:bg-cyan-500/15 border-cyan-200/80 dark:border-cyan-400/30 hover:border-cyan-400 dark:hover:border-cyan-400/60',
      toneVal: 'text-cyan-700 dark:text-cyan-300',
      toneDot: 'bg-cyan-500',
    },
    {
      kode: 'VERIFIKASI_KORSUB',
      judul: '3. Verifikasi KORSUB',
      nilai: rekap.verifikasiKorsub,
      sub: 'Semua berkas tercatat di kolom Korsub Tematik / Survei',
      toneBg: 'bg-sky-50 dark:bg-sky-500/15 border-sky-200/80 dark:border-sky-400/30 hover:border-sky-400 dark:hover:border-sky-400/60',
      toneVal: 'text-sky-700 dark:text-sky-300',
      toneDot: 'bg-sky-500',
    },
    {
      kode: 'ANTRE_KASI',
      judul: '4. Pemeriksaan & Persetujuan Kasi',
      nilai: rekap.antreKasi,
      sub: 'Sudah diperiksa Korsub, menunggu persetujuan Kasi',
      toneBg: 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200/80 dark:border-indigo-400/30 hover:border-indigo-400 dark:hover:border-indigo-400/60',
      toneVal: 'text-indigo-700 dark:text-indigo-300',
      toneDot: 'bg-indigo-500',
    },
    {
      kode: 'KASI_BELUM_SELESAI',
      judul: '5. Siap Kirim',
      nilai: rekap.kasiBelumSelesai,
      sub: 'Berkas di Pak Hari Purwanto, status SP BA, dan 307 yang siap dikirim',
      toneBg: 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-400/30 hover:border-emerald-400 dark:hover:border-emerald-400/60',
      toneVal: 'text-emerald-700 dark:text-emerald-300',
      toneDot: 'bg-emerald-500',
    },
  ];

  return (
    <div id="view-rekap" className="space-y-5">
      {/* Header navigasi & ekspor */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onKembaliPantau}
          className="text-[13px] font-semibold text-brand-blue hover:underline"
        >
          ← Kembali ke Pantau Berkas
        </button>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            id="btn-salin-rekap-wa"
            onClick={() => bukaModalWA(tabAktif === 'PG' ? 'PG' : 'PU', null)}
            className="h-10 px-3.5 rounded-xl bg-white dark:bg-[#10172A] hover:bg-slate-50 dark:hover:bg-white/5 border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 shadow-2xs transition-smooth"
          >
            <svg
              className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
              />
            </svg>
            <span>{tabAktif === 'PG' ? 'Salin Rekap PG (WA)' : 'Salin Rekap PU (WA)'}</span>
          </button>

          <button
            type="button"
            id="btn-ekspor-rekap-excel"
            onClick={async () => {
              try {
                await eksporRekapMultiSheet(daftarBerkas);
                onToast(
                  'Berhasil mengekspor Rekap_Tunggakan_OPNAME_SIMON_SPP.xlsx (6 sheet: PU, PG, Permohonan, Tahapan, Kecamatan, Desa).'
                );
              } catch {
                onToast('Gagal mengekspor file Excel rekap.');
              }
            }}
            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-smooth"
          >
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
                d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"
              />
            </svg>
            <span>Ekspor Rekap Multi-Sheet (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Antrean Tahapan (Bottleneck Live) */}
      <section
        id="section-rekap-bottleneck"
        aria-label="Antrean Tahapan Berkas Aktif"
        className="bg-white dark:bg-[#10172A] rounded-[22px] p-4 sm:p-6 shadow-card border border-slate-200/60 dark:border-slate-700/60 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-bold text-slate-900 dark:text-slate-100">
              Antrean Tahapan &amp; Titik Tunggakan Aktif
            </h2>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5">
              Perhitungan otomatis dari tanggal SPK, Setor PU, Korsub, dan Kasi pada sheet OPNAME.
              Klik kartu untuk langsung melihat daftar berkasnya.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11.5px] font-semibold tabular-nums">
            {`${daftarBerkas.length.toLocaleString('id-ID')} berkas dianalisis`}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
          {bottleneckCards.map((card) => (
            <button
              key={card.kode}
              id={`rekap-tahap-${card.kode}`}
              type="button"
              onClick={() => onLihatTahapan(card.kode)}
              className={`text-left p-4 rounded-2xl border transition-smooth hover:-translate-y-0.5 ${card.toneBg}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[12px] font-bold text-slate-700 dark:text-slate-200">
                  <span className={`w-2 h-2 rounded-full ${card.toneDot}`} />
                  <span>{card.judul}</span>
                </span>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Lihat →</span>
              </div>
              <p className={`text-[30px] font-extrabold leading-tight mt-2 tabular-nums ${card.toneVal}`}>
                {card.nilai.toLocaleString('id-ID')}
              </p>
              <p className="text-[11.5px] text-slate-600 dark:text-slate-300 mt-1 leading-snug">{card.sub}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Tabel Rekap PU / PG / Jenis Permohonan / Wilayah */}
      <section className="bg-white dark:bg-[#10172A] rounded-[22px] p-4 sm:p-6 shadow-card border border-slate-200/60 dark:border-slate-700/60 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap rounded-2xl bg-[#F4F7FB] dark:bg-[#131B31] p-1 border border-slate-200/70 dark:border-slate-700/60 gap-1 w-full sm:w-auto">
            <button
              type="button"
              id="tab-rekap-PU"
              onClick={() => {
                setTabAktif('PU');
                setCari('');
              }}
              className={
                tabAktif === 'PU'
                  ? 'px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#10172A] text-brand-blue shadow-xs transition-smooth'
                  : 'px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
              }
            >
              {`Petugas Ukur / PU (${rekap.rekapPU.length})`}
            </button>
            <button
              type="button"
              id="tab-rekap-PG"
              onClick={() => {
                setTabAktif('PG');
                setCari('');
              }}
              className={
                tabAktif === 'PG'
                  ? 'px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#10172A] text-brand-blue shadow-xs transition-smooth'
                  : 'px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
              }
            >
              {`Petugas Gambar / PG (${rekap.rekapPG.length})`}
            </button>
            <button
              type="button"
              id="tab-rekap-PERMOHONAN"
              onClick={() => {
                setTabAktif('PERMOHONAN');
                setCari('');
              }}
              className={
                tabAktif === 'PERMOHONAN'
                  ? 'px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#10172A] text-brand-blue shadow-xs transition-smooth'
                  : 'px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
              }
            >
              {`Jenis Permohonan (${rekap.rekapPermohonan.length})`}
            </button>
            <button
              type="button"
              id="tab-rekap-WILAYAH"
              onClick={() => {
                setTabAktif('WILAYAH');
                setCari('');
              }}
              className={
                tabAktif === 'WILAYAH'
                  ? 'px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#10172A] text-brand-blue shadow-xs transition-smooth'
                  : 'px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
              }
            >
              {`Wilayah / Kecamatan (${rekap.rekapKecamatan.length})`}
            </button>
          </div>

          <div className="relative flex items-center w-full xl:w-64 h-10 bg-[#F4F7FB] dark:bg-[#131B31] rounded-xl px-3 border border-slate-200/70 dark:border-slate-700/60 focus-within:border-brand-blue focus-within:bg-white dark:focus-within:bg-[#10172A] transition-smooth">
            <svg
              className="w-4 h-4 text-slate-400 mr-2 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
            </svg>
            <input
              id="rekap-search-input"
              type="text"
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder={
                tabAktif === 'PU'
                  ? 'Cari nama PU...'
                  : tabAktif === 'PG'
                  ? 'Cari nama PG...'
                  : tabAktif === 'PERMOHONAN'
                  ? 'Cari jenis permohonan...'
                  : 'Cari kecamatan atau desa...'
              }
              className="w-full bg-transparent text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Konten Tab PU */}
        {tabAktif === 'PU' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Acuan batas waktu sesuai sheet <code>Live View</code>: berkas ukur dengan SPK belum
                setor <strong>&gt; 10 hari</strong> ditandai sebagai tunggakan PU.
              </span>
              <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                {`Total Tunggakan PU > 10 Hari: ${totalTunggakanPU10.toLocaleString('id-ID')} berkas`}
              </span>
            </div>

            <StickyPinnedDock
              id="rekap-pu-sticky-pinned"
              items={pinnedPuDock}
              judul="Petugas Ukur Disematkan"
              variant="sticky-page"
              onUnpin={pinPU.togglePin}
              onClearAll={pinPU.clearPins}
            />

            <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-700/60 rounded-2xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4">Nama PU</th>
                    <th className="py-3 px-4 text-right">Total Ukur</th>
                    <th className="py-3 px-4 text-right">Selesai</th>
                    <th className="py-3 px-4 text-right">Aktif</th>
                    <th className="py-3 px-4 text-right">Belum Setor PU</th>
                    <th className="py-3 px-4 text-right">&gt; 10 Hari</th>
                    <th className="py-3 px-4 min-w-[140px]">Progres</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody id="tbody-rekap-pu" className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                  {puTampil.map((r, idx) => {
                    const disematkan = pinPU.isPinned(r.nama);
                    return (
                    <tr
                      key={r.nama}
                      data-pinned-row={disematkan ? 'true' : undefined}
                      className={`transition-smooth ${
                        disematkan ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25' : 'hover:bg-blue-50/30 dark:hover:bg-blue-500/12'
                      }`}
                    >
                      <td className="py-3 px-4 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2">
                          <PinRowButton
                            pinned={disematkan}
                            itemKey={r.nama}
                            label={r.nama}
                            size="xs"
                            onToggle={() => pinPU.togglePin(r.nama)}
                          />
                          <span>{r.nama}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        {r.total.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {r.selesai.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                        {r.aktif.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            r.belumSetor > 0
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {r.belumSetor.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            r.tunggakanBatas > 0
                              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {r.tunggakanBatas.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${r.persenTuntas}%` }}
                            />
                          </div>
                          <span className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300 tabular-nums w-9 text-right">
                            {formatPersen(r.selesai, r.total)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onLihatBerkasPU(r.nama)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-brand-blue text-xs font-bold transition-smooth"
                          >
                            Lihat Berkas
                          </button>
                          <button
                            type="button"
                            title="Pilih & salin pesan WhatsApp untuk PU ini"
                            onClick={() => bukaModalWA('PU', r.nama)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-smooth"
                          >
                            Salin WA
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Konten Tab PG */}
        {tabAktif === 'PG' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Acuan batas waktu sesuai sheet <code>Live View</code>: berkas aktif di PG lebih dari{' '}
                <strong>4 hari</strong> sejak setor PU / tanggal posisi ditandai sebagai tunggakan
                PG.
              </span>
              <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                {`Total Tunggakan PG > 4 Hari: ${totalTunggakanPG4.toLocaleString('id-ID')} berkas`}
              </span>
            </div>

            <StickyPinnedDock
              id="rekap-pg-sticky-pinned"
              items={pinnedPgDock}
              judul="Petugas Gambar Disematkan"
              variant="sticky-page"
              onUnpin={pinPG.togglePin}
              onClearAll={pinPG.clearPins}
            />

            <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-700/60 rounded-2xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4">Nama PG / Entry SU</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Selesai</th>
                    <th className="py-3 px-4 text-right">Aktif</th>
                    <th className="py-3 px-4 text-right">Belum Korsub</th>
                    <th className="py-3 px-4 text-right">&gt; 4 Hari</th>
                    <th className="py-3 px-4 min-w-[140px]">Progres</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody id="tbody-rekap-pg" className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                  {pgTampil.map((r, idx) => {
                    const disematkan = pinPG.isPinned(r.nama);
                    return (
                    <tr
                      key={r.nama}
                      data-pinned-row={disematkan ? 'true' : undefined}
                      className={`transition-smooth ${
                        disematkan ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25' : 'hover:bg-blue-50/30 dark:hover:bg-blue-500/12'
                      }`}
                    >
                      <td className="py-3 px-4 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2">
                          <PinRowButton
                            pinned={disematkan}
                            itemKey={r.nama}
                            label={r.nama}
                            size="xs"
                            onToggle={() => pinPG.togglePin(r.nama)}
                          />
                          <span>{r.nama}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        {r.total.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {r.selesai.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                        {r.aktif.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            r.belumSetor > 0
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {r.belumSetor.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            r.tunggakanBatas > 0
                              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {r.tunggakanBatas.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-brand-blue"
                              style={{ width: `${r.persenTuntas}%` }}
                            />
                          </div>
                          <span className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300 tabular-nums w-9 text-right">
                            {formatPersen(r.selesai, r.total)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onLihatBerkasPG(r.nama)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-brand-blue text-xs font-bold transition-smooth"
                          >
                            Lihat Berkas
                          </button>
                          <button
                            type="button"
                            title="Pilih & salin pesan WhatsApp untuk PG ini"
                            onClick={() => bukaModalWA('PG', r.nama)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-smooth"
                          >
                            Salin WA
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Konten Tab Jenis Permohonan */}
        {tabAktif === 'PERMOHONAN' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rekap otomatis pengganti sheet <code>REKAP</code>, <code>PENATAAN BATAS</code>, dan{' '}
              <code>LINTOR WAKAF</code> — diurutkan dari jumlah tunggakan aktif terbanyak.
            </p>

            <StickyPinnedDock
              id="rekap-perm-sticky-pinned"
              items={pinnedPermDock}
              judul="Jenis Permohonan Disematkan"
              variant="sticky-page"
              onUnpin={pinPerm.togglePin}
              onClearAll={pinPerm.clearPins}
            />

            <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-700/60 rounded-2xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4">Jenis Permohonan</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Selesai</th>
                    <th className="py-3 px-4 text-right">Tunggakan / Aktif</th>
                    <th className="py-3 px-4 text-right">&gt; 14 Hari</th>
                    <th className="py-3 px-4 min-w-[140px]">Progres</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody id="tbody-rekap-permohonan" className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                  {permTampil.map((r, idx) => {
                    const disematkan = pinPerm.isPinned(r.permohonan);
                    return (
                    <tr
                      key={r.permohonan}
                      data-pinned-row={disematkan ? 'true' : undefined}
                      className={`transition-smooth ${
                        disematkan ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25' : 'hover:bg-blue-50/30 dark:hover:bg-blue-500/12'
                      }`}
                    >
                      <td className="py-3 px-4 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100 max-w-[340px]">
                        <div className="flex items-center gap-2">
                          <PinRowButton
                            pinned={disematkan}
                            itemKey={r.permohonan}
                            label={r.permohonan}
                            size="xs"
                            onToggle={() => pinPerm.togglePin(r.permohonan)}
                          />
                          <span>{r.permohonan}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        {r.total.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {r.selesai.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            r.aktif > 0
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {r.aktif.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            r.lebih14 > 0
                              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {r.lebih14.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${r.persenTuntas}%` }}
                            />
                          </div>
                          <span className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300 tabular-nums w-9 text-right">
                            {formatPersen(r.selesai, r.total)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onLihatBerkasPermohonan(r.permohonan)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-brand-blue text-xs font-bold transition-smooth"
                        >
                          Lihat Berkas
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Konten Tab Wilayah (Kecamatan & Desa) */}
        {tabAktif === 'WILAYAH' && (
          <div id="panel-rekap-wilayah" className="space-y-4">
            {/* Sub-mode & ringkasan singkat */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-[#F4F7FB] dark:bg-[#131B31] p-1 border border-slate-200/70 dark:border-slate-700/60 gap-1">
                <button
                  type="button"
                  id="subtab-wilayah-kecamatan"
                  onClick={() => setModeWilayah('KECAMATAN')}
                  className={
                    modeWilayah === 'KECAMATAN'
                      ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-[#10172A] text-brand-blue shadow-2xs transition-smooth'
                      : 'px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
                  }
                >
                  {`Per Kecamatan (${rekap.rekapKecamatan.length})`}
                </button>
                <button
                  type="button"
                  id="subtab-wilayah-desa"
                  onClick={() => setModeWilayah('DESA')}
                  className={
                    modeWilayah === 'DESA'
                      ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-[#10172A] text-brand-blue shadow-2xs transition-smooth'
                      : 'px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
                  }
                >
                  {`Per Desa (${rekap.rekapDesa.length})`}
                </button>
                {onBukaPetaWilayah && (
                  <button
                    type="button"
                    id="btn-buka-peta-spasial"
                    onClick={() => onBukaPetaWilayah()}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-brand-blue hover:bg-brand-blueDark text-white inline-flex items-center gap-1.5 shadow-xs transition-smooth"
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth="2.1"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 4.5 3.5 7v12.5L9 17l6 2.5 5.5-2.5V4.5L15 7Z"
                      />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 4.5V17M15 7v12.5" />
                    </svg>
                    <span>Peta Spasial</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold tabular-nums">
                  {`${rekap.rekapKecamatan.length} Kecamatan · ${rekap.rekapDesa.length} Desa`}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-400/30 text-amber-800 dark:text-amber-300 font-bold tabular-nums">
                  {`Belum Setor PU: ${totalBelumSetorWilayah.toLocaleString('id-ID')} berkas`}
                </span>
              </div>
            </div>

            {/* Strip Top 3 Kecamatan Prioritas Ukur Lapangan */}
            {top3KecamatanPrioritas.length > 0 && (
              <div
                id="wilayah-prioritas-strip"
                className="rounded-2xl bg-gradient-to-r from-blue-50/75 via-slate-50/80 to-amber-50/60 border border-slate-200/80 dark:border-slate-700/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100">
                      Prioritas Jadwal Ukur Lapangan (Belum Setor PU Terbanyak)
                    </p>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      Kelompokkan jadwal ukur ke wilayah dengan antrean tertinggi agar perjalanan
                      lapangan petugas ukur lebih efisien.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Klik kartu untuk langsung buka daftar berkas
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {top3KecamatanPrioritas.map((item, idx) => (
                    <button
                      key={item.kecamatan}
                      id={`prioritas-kec-${idx + 1}`}
                      type="button"
                      onClick={() => onLihatBerkasWilayah(item.kecamatan)}
                      className="text-left rounded-xl bg-white/95 dark:bg-[#10172A]/95 hover:bg-white dark:hover:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 hover:border-brand-blue/50 p-3.5 shadow-2xs transition-smooth hover:-translate-y-0.5 flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-blue">
                          <span className="w-5 h-5 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 inline-flex items-center justify-center text-[10.5px]">
                            {idx + 1}
                          </span>
                          <span>{`Kec. ${item.kecamatan}`}</span>
                        </span>
                        <span className="text-[11px] font-bold text-slate-400">Lihat →</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-lg font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                          {`${item.belumSetorPU.toLocaleString('id-ID')} Belum Setor PU`}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {`${item.aktif.toLocaleString('id-ID')} Belum Tuntas · ${item.jumlahDesa} Desa · ${formatPersen(item.selesai, item.total)} Tuntas`}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Sub-tabel Per Kecamatan (dengan akordeon rincian desa) */}
            {modeWilayah === 'KECAMATAN' && (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Diurutkan dari jumlah <strong>Belum Setor PU</strong> dan{' '}
                  <strong>Belum Tuntas</strong> terbanyak. Klik <strong>Rincian Desa</strong> untuk
                  melihat sebaran desa di kecamatan tersebut.
                </p>

                <StickyPinnedDock
                  id="rekap-kec-sticky-pinned"
                  items={pinnedKecDock}
                  judul="Kecamatan Disematkan"
                  variant="sticky-page"
                  onUnpin={pinKec.togglePin}
                  onClearAll={pinKec.clearPins}
                />

                <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-700/60 rounded-2xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4 w-12">No</th>
                        <th className="py-3 px-4">Kecamatan</th>
                        <th className="py-3 px-4 text-right">Total</th>
                        <th className="py-3 px-4 text-right">Selesai</th>
                        <th className="py-3 px-4 text-right">Belum Tuntas</th>
                        <th className="py-3 px-4 text-right">Belum Setor PU</th>
                        <th className="py-3 px-4 text-right">&gt; 14 Hari</th>
                        <th className="py-3 px-4 min-w-[135px]">Progres</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody
                      id="tbody-rekap-kecamatan"
                      className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]"
                    >
                      {kecTampil.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 px-4 text-center text-xs text-slate-400">
                            {`Tidak ada kecamatan atau desa yang cocok dengan kata kunci "${cari}".`}
                          </td>
                        </tr>
                      ) : (
                        kecTampil.map((r, idx) => {
                          const isExpanded = expandedKec === r.kecamatan;
                          const disematkanKec = pinKec.isPinned(r.kecamatan);
                          const kecMatchesQuery = !q || r.kecamatan.toLowerCase().includes(q);
                          const desaDiKec = urutkanDenganPin(
                            kecMatchesQuery
                              ? r.desaList
                              : r.desaList.filter((d) => d.desa.toLowerCase().includes(q)),
                            (d) => keyDesa(r.kecamatan, d.desa),
                            pinDesa.pinnedIds
                          );
                          const pinnedDesaDiKecDock: StickyPinnedItem[] = desaDiKec
                            .filter((d) => pinDesa.isPinned(keyDesa(r.kecamatan, d.desa)))
                            .map((d) => ({
                              id: keyDesa(r.kecamatan, d.desa),
                              judul: d.desa,
                              subjudul: `Total ${d.total} • Belum Tuntas ${d.aktif}`,
                              badgeText: `Belum Setor PU: ${d.belumSetorPU}`,
                              badgeClass:
                                d.belumSetorPU > 0
                                  ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/70',
                              onClick: () => onLihatBerkasWilayah(r.kecamatan, d.desa),
                            }));

                          return (
                            <React.Fragment key={r.kecamatan}>
                              <tr
                                data-pinned-row={disematkanKec ? 'true' : undefined}
                                className={
                                  disematkanKec
                                    ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25 transition-smooth'
                                    : isExpanded
                                    ? 'bg-blue-50/45 dark:bg-blue-500/12 transition-smooth'
                                    : 'hover:bg-blue-50/30 dark:hover:bg-blue-500/12 transition-smooth'
                                }
                              >
                                <td className="py-3 px-4 text-xs text-slate-400 tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-start gap-2">
                                    <PinRowButton
                                      pinned={disematkanKec}
                                      itemKey={r.kecamatan}
                                      label={`Kec. ${r.kecamatan}`}
                                      size="xs"
                                      onToggle={() => pinKec.togglePin(r.kecamatan)}
                                    />
                                    <div>
                                      <div className="font-bold text-slate-900 dark:text-slate-100">{r.kecamatan}</div>
                                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                          {`${r.jumlahDesa} desa`}
                                        </span>
                                        {q && !kecMatchesQuery && (
                                          <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-brand-blue text-[10.5px] font-semibold">
                                            {`Cocok ${desaDiKec.length} desa`}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                                  {r.total.toLocaleString('id-ID')}
                                </td>
                                <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  {r.selesai.toLocaleString('id-ID')}
                                </td>
                                <td className="py-3 px-4 text-right font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                                  {r.aktif.toLocaleString('id-ID')}
                                </td>
                                <td className="py-3 px-4 text-right tabular-nums">
                                  <span
                                    className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                      r.belumSetorPU > 0
                                        ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {r.belumSetorPU.toLocaleString('id-ID')}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right tabular-nums">
                                  <span
                                    className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                      r.lebih14 > 0
                                        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30'
                                        : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {r.lebih14.toLocaleString('id-ID')}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-emerald-500"
                                        style={{ width: `${r.persenTuntas}%` }}
                                      />
                                    </div>
                                    <span className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300 tabular-nums w-9 text-right">
                                      {formatPersen(r.selesai, r.total)}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      data-kec-toggle={r.kecamatan}
                                      onClick={() =>
                                        setExpandedKec((prev) =>
                                          prev === r.kecamatan ? null : r.kecamatan
                                        )
                                      }
                                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-smooth ${
                                        isExpanded
                                          ? 'bg-brand-blue text-white'
                                          : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                                      }`}
                                    >
                                      <span>Rincian Desa</span>
                                      <svg
                                        className={`w-3.5 h-3.5 transition-transform ${
                                          isExpanded ? 'rotate-180' : ''
                                        }`}
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth="2.4"
                                      >
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          d="M19 9l-7 7-7-7"
                                        />
                                      </svg>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onLihatBerkasWilayah(r.kecamatan)}
                                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-brand-blue text-xs font-bold transition-smooth"
                                    >
                                      Lihat Berkas
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {isExpanded && (
                                <tr className="bg-[#F8FAFD] dark:bg-[#141D33]">
                                  <td colSpan={9} className="p-3 sm:p-4">
                                    <div className="rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 overflow-hidden shadow-2xs">
                                      <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-[#141D33]/90 border-b border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                          {`Rincian Desa di Kecamatan ${r.kecamatan} (${desaDiKec.length} desa)`}
                                        </span>
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                          Diurutkan dari Belum Setor PU &amp; Belum Tuntas terbanyak
                                        </span>
                                      </div>

                                      <StickyPinnedDock
                                        items={pinnedDesaDiKecDock}
                                        judul={`Desa Disematkan (${r.kecamatan})`}
                                        variant="fixed-header"
                                        onUnpin={pinDesa.togglePin}
                                        onClearAll={pinDesa.clearPins}
                                      />

                                      <div className="max-h-[320px] overflow-y-auto overflow-x-auto">
                                        <table className="w-full text-left border-collapse">
                                          <thead className="sticky top-0 bg-white dark:bg-[#10172A] border-b border-slate-200/80 dark:border-slate-700/60 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                                            <tr>
                                              <th className="py-2 px-4 w-10">No</th>
                                              <th className="py-2 px-4">Nama Desa</th>
                                              <th className="py-2 px-4 text-right">Total</th>
                                              <th className="py-2 px-4 text-right">Selesai</th>
                                              <th className="py-2 px-4 text-right">Belum Tuntas</th>
                                              <th className="py-2 px-4 text-right">
                                                Belum Setor PU
                                              </th>
                                              <th className="py-2 px-4 text-right">&gt; 14 Hari</th>
                                              <th className="py-2 px-4 text-right">% Tuntas</th>
                                              <th className="py-2 px-4 text-right">Aksi</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[12.5px]">
                                            {desaDiKec.map((d, dIdx) => {
                                              const dKey = keyDesa(r.kecamatan, d.desa);
                                              const disematkanDesa = pinDesa.isPinned(dKey);
                                              return (
                                              <tr
                                                key={`${r.kecamatan}-${d.desa}`}
                                                data-pinned-row={disematkanDesa ? 'true' : undefined}
                                                className={`transition-smooth ${
                                                  disematkanDesa
                                                    ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25'
                                                    : 'hover:bg-blue-50/35 dark:hover:bg-blue-500/12'
                                                }`}
                                              >
                                                <td className="py-2 px-4 text-[11px] text-slate-400 tabular-nums">
                                                  {dIdx + 1}
                                                </td>
                                                <td className="py-2 px-4 font-semibold text-slate-800 dark:text-slate-100">
                                                  <div className="flex items-center gap-1.5">
                                                    <PinRowButton
                                                      pinned={disematkanDesa}
                                                      itemKey={dKey}
                                                      label={d.desa}
                                                      size="xs"
                                                      onToggle={() => pinDesa.togglePin(dKey)}
                                                    />
                                                    <span>{d.desa}</span>
                                                  </div>
                                                </td>
                                                <td className="py-2 px-4 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                                                  {d.total.toLocaleString('id-ID')}
                                                </td>
                                                <td className="py-2 px-4 text-right text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                                                  {d.selesai.toLocaleString('id-ID')}
                                                </td>
                                                <td className="py-2 px-4 text-right font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                                                  {d.aktif.toLocaleString('id-ID')}
                                                </td>
                                                <td className="py-2 px-4 text-right tabular-nums">
                                                  <span
                                                    className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                      d.belumSetorPU > 0
                                                        ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30'
                                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                                    }`}
                                                  >
                                                    {d.belumSetorPU.toLocaleString('id-ID')}
                                                  </span>
                                                </td>
                                                <td className="py-2 px-4 text-right tabular-nums">
                                                  <span
                                                    className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                      d.lebih14 > 0
                                                        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30'
                                                        : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                    }`}
                                                  >
                                                    {d.lebih14.toLocaleString('id-ID')}
                                                  </span>
                                                </td>
                                                <td className="py-2 px-4 text-right text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                                  {formatPersen(d.selesai, d.total)}
                                                </td>
                                                <td className="py-2 px-4 text-right whitespace-nowrap">
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      onLihatBerkasWilayah(r.kecamatan, d.desa)
                                                    }
                                                    className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-brand-blue text-[11.5px] font-bold transition-smooth"
                                                  >
                                                    Lihat Berkas
                                                  </button>
                                                </td>
                                              </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Sub-tabel Per Desa (peringkat seluruh desa/kelurahan) */}
            {modeWilayah === 'DESA' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {q
                      ? `Menampilkan ${desaTampil.length.toLocaleString('id-ID')} desa/kelurahan cocok dengan "${cari}".`
                      : `Menampilkan ${Math.min(
                          tampilSemuaDesa ? desaTampil.length : 50,
                          desaTampil.length
                        ).toLocaleString('id-ID')} dari ${desaTampil.length.toLocaleString(
                          'id-ID'
                        )} desa/kelurahan — diurutkan dari Belum Setor PU & Belum Tuntas terbanyak.`}
                  </span>
                  {!q && desaTampil.length > 50 && (
                    <button
                      type="button"
                      id="btn-toggle-semua-desa"
                      onClick={() => setTampilSemuaDesa((prev) => !prev)}
                      className="text-xs font-bold text-brand-blue hover:underline"
                    >
                      {tampilSemuaDesa
                        ? 'Ringkas ke 50 Desa Teratas'
                        : `Tampilkan Semua ${desaTampil.length} Desa`}
                    </button>
                  )}
                </div>

                <StickyPinnedDock
                  id="rekap-desa-sticky-pinned"
                  items={pinnedDesaDock}
                  judul="Desa Disematkan"
                  variant="sticky-page"
                  onUnpin={pinDesa.togglePin}
                  onClearAll={pinDesa.clearPins}
                />

                <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-700/60 rounded-2xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4 w-12">No</th>
                        <th className="py-3 px-4">Nama Desa</th>
                        <th className="py-3 px-4">Kecamatan</th>
                        <th className="py-3 px-4 text-right">Total</th>
                        <th className="py-3 px-4 text-right">Selesai</th>
                        <th className="py-3 px-4 text-right">Belum Tuntas</th>
                        <th className="py-3 px-4 text-right">Belum Setor PU</th>
                        <th className="py-3 px-4 text-right">&gt; 14 Hari</th>
                        <th className="py-3 px-4 min-w-[130px]">Progres</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody id="tbody-rekap-desa" className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                      {desaTampil.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-10 px-4 text-center text-xs text-slate-400">
                            {`Tidak ada desa yang cocok dengan kata kunci "${cari}".`}
                          </td>
                        </tr>
                      ) : (
                        (q || tampilSemuaDesa ? desaTampil : desaTampil.slice(0, 50)).map(
                          (d, idx) => {
                            const dKey = keyDesa(d.kecamatan, d.desa);
                            const disematkanDesa = pinDesa.isPinned(dKey);
                            return (
                            <tr
                              key={`${d.kecamatan}-${d.desa}`}
                              data-pinned-row={disematkanDesa ? 'true' : undefined}
                              className={`transition-smooth ${
                                disematkanDesa
                                  ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25'
                                  : 'hover:bg-blue-50/30 dark:hover:bg-blue-500/12'
                              }`}
                            >
                              <td className="py-3 px-4 text-xs text-slate-400 tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                                <div className="flex items-center gap-2">
                                  <PinRowButton
                                    pinned={disematkanDesa}
                                    itemKey={dKey}
                                    label={d.desa}
                                    size="xs"
                                    onToggle={() => pinDesa.togglePin(dKey)}
                                  />
                                  <span>{d.desa}</span>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                {d.kecamatan}
                              </td>
                              <td className="py-3 px-4 text-right font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                                {d.total.toLocaleString('id-ID')}
                              </td>
                              <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {d.selesai.toLocaleString('id-ID')}
                              </td>
                              <td className="py-3 px-4 text-right font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                                {d.aktif.toLocaleString('id-ID')}
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                    d.belumSetorPU > 0
                                      ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {d.belumSetorPU.toLocaleString('id-ID')}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                    d.lebih14 > 0
                                      ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30'
                                      : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  {d.lebih14.toLocaleString('id-ID')}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-brand-blue"
                                      style={{ width: `${d.persenTuntas}%` }}
                                    />
                                  </div>
                                  <span className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300 tabular-nums w-9 text-right">
                                    {formatPersen(d.selesai, d.total)}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onLihatBerkasWilayah(d.kecamatan, d.desa)}
                                  className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-brand-blue text-xs font-bold transition-smooth"
                                >
                                  Lihat Berkas
                                </button>
                              </td>
                            </tr>
                            );
                          }
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <WaRekapModal
        open={waModalOpen}
        initialMode={waModalMode}
        initialPetugasTunggal={waPetugasTunggal}
        daftarBerkas={daftarBerkas}
        rekapPU={rekap.rekapPU}
        rekapPG={rekap.rekapPG}
        belumSetorPU={rekap.belumSetorPU}
        onTutup={() => setWaModalOpen(false)}
        onToast={onToast}
      />
    </div>
  );
}
