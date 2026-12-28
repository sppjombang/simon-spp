'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PeriodeBulanFilter from '@/components/PeriodeBulanFilter';
import {
  PinRowButton,
  StickyPinnedDock,
  type StickyPinnedItem,
} from '@/components/PinControls';
import { STATUS_STANDAR_LIST, UKURAN_HALAMAN } from '@/data/constants';
import {
  adalahStatusTuntas,
  adalahTanggalISOValid,
  formatBulanTahunTeks,
  formatLabelStatus,
  formatRentangBulanTeks,
  formatTanggalTeks,
  gayaLencanaStatus,
  hitungLamaHari,
  LABEL_FILTER_KORSUB,
  teksLencanaPosisi,
} from '@/lib/berkas-engine';
import { urutkanDenganPin, usePinDaftar } from '@/lib/pin-store';
import type {
  BerkasRecord,
  FilterVerifikasiKorsub,
  RingkasanFilterKorsub,
  UrutanBerkas,
} from '@/types/simon';

interface PantauTableSectionProps {
  hasil: BerkasRecord[];
  totalSemuaBerkas: number;
  bolehLihatKet: boolean;
  halamanTabel: number;
  kataKunci: string;
  statusFilter: string;
  kecamatan: string;
  desaFilter: string;
  permohonan: string;
  petugas: string;
  namaPUFilter: string;
  namaPGFilter: string;
  verifikasiKorsubFilter: string;
  ringkasanKorsub: RingkasanFilterKorsub;
  kondisiKhusus: string;
  modeUrut: UrutanBerkas;
  kartuKpiAktif: string | null;
  irisanDonatAktif: string | null;
  bulanPosisiFilter: string | null;
  periodeBulanDari: string;
  periodeBulanSampai: string;
  tahunTersedia: number[];
  opsiKecamatan: string[];
  opsiDesa: string[];
  opsiPermohonan: string[];
  opsiPetugas: string[];
  opsiNamaPU: [string, number][];
  jumlahTanpaPU: number;
  opsiNamaPG: [string, number][];
  jumlahTanpaPG: number;
  onHapusSemuaPilihan: () => void;
  onEksporExcel: () => void;
  onKataKunciChange: (val: string) => void;
  onStatusChange: (val: string) => void;
  onKecamatanChange: (val: string) => void;
  onDesaChange: (val: string) => void;
  onPermohonanChange: (val: string) => void;
  onPetugasChange: (val: string) => void;
  onNamaPUChange: (val: string) => void;
  onNamaPGChange: (val: string) => void;
  onVerifikasiKorsubChange: (val: string) => void;
  onKondisiKhususChange: (val: string) => void;
  onUbahUrutan: (val: UrutanBerkas) => void;
  onPeriodeBulanChange: (dari: string, sampai: string) => void;
  onUbahHalaman: (delta: number) => void;
  onBukaRincian: (id: string) => void;
}

function renderSelTanggalTeks(val: string | null | undefined) {
  if (!val) return <span className="text-slate-300">-</span>;
  if (adalahTanggalISOValid(val)) {
    return <span className="tabular-nums whitespace-nowrap">{formatTanggalTeks(val)}</span>;
  }
  return <span className="text-orange-600 dark:text-orange-400 font-semibold whitespace-nowrap">{val}</span>;
}

type KolomUrutKey = 'no-berkas' | 'tgl-spk' | 'status-posisi' | 'tgl-posisi';

const SORT_MENU_WIDTH = 224;

const KOLOM_URUT_MENU: Record<
  KolomUrutKey,
  {
    judul: string;
    opsi: { value: UrutanBerkas; label: string; desc: string }[];
  }
> = {
  'no-berkas': {
    judul: 'Urutkan No. Berkas Ukur',
    opsi: [
      { value: 'NO_BERKAS_ASC', label: 'No. Berkas Ukur (A–Z)', desc: 'Nomor kecil ke besar' },
      { value: 'NO_BERKAS_DESC', label: 'No. Berkas Ukur (Z–A)', desc: 'Nomor besar ke kecil' },
      { value: 'DEFAULT', label: 'Urutan Bawaan', desc: 'Kembali ke urutan standar' },
    ],
  },
  'tgl-spk': {
    judul: 'Urutkan Tanggal SPK',
    opsi: [
      { value: 'TGL_SPK_TERLAMA', label: 'Tgl SPK Terlama', desc: 'Tanggal SPK paling awal' },
      { value: 'DEFAULT', label: 'Urutan Bawaan', desc: 'Kembali ke urutan standar' },
    ],
  },
  'status-posisi': {
    judul: 'Urutkan Status & Posisi',
    opsi: [
      { value: 'TERLAMA_POSISI', label: 'Terlama Tertahan', desc: 'Durasi tertahan paling lama' },
      { value: 'DEFAULT', label: 'Urutan Bawaan', desc: 'Kembali ke urutan standar' },
    ],
  },
  'tgl-posisi': {
    judul: 'Urutkan Tanggal Posisi',
    opsi: [
      { value: 'TGL_POSISI_TERBARU', label: 'Tgl Posisi Terbaru', desc: 'Tanggal paling baru dulu' },
      { value: 'TGL_POSISI_TERLAMA', label: 'Tgl Posisi Terlama', desc: 'Tanggal paling lama dulu' },
      { value: 'DEFAULT', label: 'Urutan Bawaan', desc: 'Kembali ke urutan standar' },
    ],
  },
};

export default function PantauTableSection({
  hasil,
  totalSemuaBerkas,
  bolehLihatKet,
  halamanTabel,
  kataKunci,
  statusFilter,
  kecamatan,
  desaFilter,
  permohonan,
  petugas,
  namaPUFilter,
  namaPGFilter,
  verifikasiKorsubFilter,
  ringkasanKorsub,
  kondisiKhusus,
  modeUrut,
  kartuKpiAktif,
  irisanDonatAktif,
  bulanPosisiFilter,
  periodeBulanDari,
  periodeBulanSampai,
  tahunTersedia,
  opsiKecamatan,
  opsiDesa,
  opsiPermohonan,
  opsiPetugas,
  opsiNamaPU,
  jumlahTanpaPU,
  opsiNamaPG,
  jumlahTanpaPG,
  onHapusSemuaPilihan,
  onEksporExcel,
  onKataKunciChange,
  onStatusChange,
  onKecamatanChange,
  onDesaChange,
  onPermohonanChange,
  onPetugasChange,
  onNamaPUChange,
  onNamaPGChange,
  onVerifikasiKorsubChange,
  onKondisiKhususChange,
  onUbahUrutan,
  onPeriodeBulanChange,
  onUbahHalaman,
  onBukaRincian,
}: PantauTableSectionProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    dragged: false,
  });
  const [filterLanjutanTerbuka, setFilterLanjutanTerbuka] = useState(false);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [maxScrollX, setMaxScrollX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [openSortMenu, setOpenSortMenu] = useState<{
    key: KolomUrutKey;
    top: number;
    left: number;
  } | null>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const { pinnedIds, isPinned, togglePin, clearPins } = usePinDaftar('berkas');

  const jumlahFilterLanjutan =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (namaPUFilter !== 'ALL' ? 1 : 0) +
    (namaPGFilter !== 'ALL' ? 1 : 0) +
    (verifikasiKorsubFilter !== 'ALL' ? 1 : 0) +
    (kecamatan !== 'ALL' ? 1 : 0) +
    (desaFilter !== 'ALL' ? 1 : 0) +
    (permohonan !== 'ALL' ? 1 : 0) +
    (petugas !== 'ALL' ? 1 : 0) +
    (kondisiKhusus !== 'ALL' ? 1 : 0) +
    (periodeBulanDari || periodeBulanSampai ? 1 : 0);

  const bagianKet: string[] = [];
  const namaKpiMap: Record<string, string> = {
    SPP: 'Proses SPP',
    DISURATI_TUTUP: 'Disurati & Ditutup',
    SELESAI_GROUP: 'Selesai',
    BELUM_SELESAI: 'Belum Selesai',
  };
  const namaDonatMap: Record<string, string> = {
    SPP: 'Proses SPP',
    PHP: 'PHP',
    LOKET: 'LOKET',
    DISURATI_TUTUP: 'Disurati & Ditutup',
    SP_BA_307: 'SP BA & 307',
    MASALAH_LAIN: 'Bermasalah & Lainnya',
  };
  if (statusFilter !== 'ALL') bagianKet.push(`Status: ${formatLabelStatus(statusFilter)}`);
  if (kartuKpiAktif && kartuKpiAktif !== 'ALL') {
    bagianKet.push(`Kartu: ${namaKpiMap[kartuKpiAktif] || kartuKpiAktif}`);
  }
  if (irisanDonatAktif) {
    bagianKet.push(`Grafik: ${namaDonatMap[irisanDonatAktif] || irisanDonatAktif}`);
  }
  if (bulanPosisiFilter) {
    bagianKet.push(
      `Bulan Posisi: ${formatBulanTahunTeks(bulanPosisiFilter) || bulanPosisiFilter}`
    );
  }
  const teksPeriode = formatRentangBulanTeks(periodeBulanDari, periodeBulanSampai);
  if (teksPeriode) bagianKet.push(`Periode: ${teksPeriode}`);
  if (kataKunci) bagianKet.push(`Cari: "${kataKunci}"`);
  if (kecamatan !== 'ALL') bagianKet.push(`Kec. ${kecamatan}`);
  if (desaFilter !== 'ALL') bagianKet.push(`Desa: ${desaFilter}`);
  if (permohonan !== 'ALL') bagianKet.push(permohonan);
  if (petugas !== 'ALL') bagianKet.push(`Petugas: ${petugas}`);
  if (namaPUFilter !== 'ALL') {
    bagianKet.push(namaPUFilter === 'TANPA_PU' ? 'PU: Belum Ada' : `PU: ${namaPUFilter}`);
  }
  if (namaPGFilter !== 'ALL') {
    bagianKet.push(namaPGFilter === 'TANPA_PG' ? 'PG: Belum Ada' : `PG: ${namaPGFilter}`);
  }
  if (verifikasiKorsubFilter !== 'ALL') {
    bagianKet.push(
      `Verifikasi KORSUB: ${
        LABEL_FILTER_KORSUB[verifikasiKorsubFilter as FilterVerifikasiKorsub] ||
        verifikasiKorsubFilter
      }`
    );
  }
  const namaKondisiMap: Record<string, string> = {
    SELESAI_LOKET_PHP: 'Selesai (LOKET & PHP)',
    BELUM_SELESAI_NON_LOKET_PHP: 'Belum Selesai (Selain LOKET & PHP)',
    DATA_JANGGAL: 'Tahun / Tanggal Janggal',
    TIDAK_DI_UNGGAHAN: 'Tidak Ada di Unggahan Terakhir',
    BERKAS_GANDA: 'Berkas Ganda',
    BELUM_SETOR_PU: 'Belum Setor PU',
    PROSES_PG: 'Pemetaan (PG)',
    VERIFIKASI_KORSUB: 'Verifikasi KORSUB (Tematik / Survei)',
    ANTRE_KORSUB: 'Antre Korsub',
    ANTRE_KASI: 'Pemeriksaan & Persetujuan Kasi',
    KASI_BELUM_SELESAI: 'Siap Kirim',
  };
  if (kondisiKhusus !== 'ALL') {
    bagianKet.push(namaKondisiMap[kondisiKhusus] || 'Kondisi Khusus');
  }

  const hasilTerpin = useMemo(
    () => urutkanDenganPin(hasil, (b) => b.id, pinnedIds),
    [hasil, pinnedIds]
  );

  const pinnedDockItems = useMemo<StickyPinnedItem[]>(
    () =>
      hasilTerpin
        .filter((b) => isPinned(b.id))
        .map((b) => {
          const noTampil = b.noBerkasUkur || b.nonUkur || b.berkas;
          const hari = hitungLamaHari(b.tanggalPosisiISO);
          const metaHari =
            hari === null
              ? 'Tgl invalid'
              : adalahStatusTuntas(b.statusStandar)
              ? 'Tuntas'
              : `${hari} hari`;
          return {
            id: b.id,
            judul: `${noTampil} — ${b.nama}`,
            subjudul: `${b.desa ? `${b.desa}, ` : ''}Kec. ${b.kecamatan}`,
            badgeText: teksLencanaPosisi(b),
            badgeClass: gayaLencanaStatus(b.statusStandar),
            metaKanan: metaHari,
            onClick: () => onBukaRincian(b.id),
          };
        }),
    [hasilTerpin, isPinned, onBukaRincian]
  );

  const totalHalaman = Math.max(1, Math.ceil(hasilTerpin.length / UKURAN_HALAMAN));
  const pageSafe = Math.min(Math.max(1, halamanTabel), totalHalaman);
  const mulai = (pageSafe - 1) * UKURAN_HALAMAN;
  const selesaiIdx = Math.min(mulai + UKURAN_HALAMAN, hasilTerpin.length);
  const irisan = hasilTerpin.slice(mulai, selesaiIdx);

  const syncScrollMetrics = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nextMax = Math.max(0, el.scrollWidth - el.clientWidth);
    const nextLeft = Math.min(Math.max(0, el.scrollLeft), nextMax);
    setMaxScrollX((prev) => (prev === nextMax ? prev : nextMax));
    setScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
  }, []);

  useEffect(() => {
    syncScrollMetrics();
    const el = scrollRef.current;
    window.addEventListener('resize', syncScrollMetrics);
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncScrollMetrics);
      ro.observe(el);
    }
    return () => {
      window.removeEventListener('resize', syncScrollMetrics);
      if (ro) ro.disconnect();
    };
  }, [syncScrollMetrics, irisan.length, bolehLihatKet]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const drag = dragStateRef.current;
      const el = scrollRef.current;
      if (!drag.active || !el) return;
      const dx = e.clientX - drag.startX;
      if (!drag.dragged && Math.abs(dx) > 5) {
        drag.dragged = true;
        setIsDragging(true);
      }
      if (drag.dragged) {
        el.scrollLeft = drag.startScrollLeft - dx;
      }
    };

    const onMouseUp = () => {
      const drag = dragStateRef.current;
      if (!drag.active) return;
      drag.active = false;
      setIsDragging(false);
      if (drag.dragged) {
        window.setTimeout(() => {
          dragStateRef.current.dragged = false;
        }, 0);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const handleTableMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || maxScrollX <= 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, label')) return;
    const el = scrollRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      dragged: false,
    };
  };

  const geserHorizontal = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const lompatHorizontal = (targetLeft: number) => {
    scrollRef.current?.scrollTo({ left: targetLeft, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!openSortMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && sortMenuRef.current?.contains(target)) return;
      if (target?.closest(`[data-sort-trigger="${openSortMenu.key}"]`)) return;
      setOpenSortMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenSortMenu(null);
    };
    const handleDismiss = () => setOpenSortMenu(null);
    const tableScrollEl = scrollRef.current;

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss);
    tableScrollEl?.addEventListener('scroll', handleDismiss);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss);
      tableScrollEl?.removeEventListener('scroll', handleDismiss);
    };
  }, [openSortMenu]);

  const handleToggleSortMenu = (
    key: KolomUrutKey,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    if (openSortMenu?.key === key) {
      setOpenSortMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - SORT_MENU_WIDTH - 8)
    );
    const estHeight = KOLOM_URUT_MENU[key].opsi.length * 46 + 38;
    const openUpward = window.innerHeight - rect.bottom < 190 && rect.top > estHeight + 12;
    const top = openUpward ? Math.max(8, rect.top - estHeight - 6) : rect.bottom + 6;
    setOpenSortMenu({ key, top, left });
  };

  const renderSortHeaderTrigger = (
    id: string,
    key: KolomUrutKey,
    label: string,
    activeBadge: string | null,
    title: string,
    isStickyLeft = false
  ) => {
    const isMenuOpen = openSortMenu?.key === key;
    const hasActiveSort = activeBadge !== null;
    return (
      <button
        type="button"
        id={id}
        data-sort-trigger={key}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        onClick={(e) => handleToggleSortMenu(key, e)}
        title={title}
        className={`inline-flex items-center gap-1.5 uppercase tracking-wider font-bold transition-smooth ${
          hasActiveSort || isMenuOpen
            ? 'text-brand-blue'
            : isStickyLeft
            ? 'text-slate-600 dark:text-slate-300 hover:text-brand-blue'
            : 'text-slate-500 dark:text-slate-400 hover:text-brand-blue'
        }`}
      >
        <span>{label}</span>
        {activeBadge && (
          <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-400/30 text-[9.5px] font-extrabold text-brand-blue normal-case tracking-normal">
            {activeBadge}
          </span>
        )}
        <svg
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            isMenuOpen ? 'rotate-180' : ''
          }`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2.4"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
    );
  };

  const handlePageDelta = (delta: number) => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
      scrollRef.current.scrollTop = 0;
    }
    setScrollLeft(0);
    onUbahHalaman(delta);
  };

  return (
    <section
      id="section-daftar-monitoring"
      aria-label="Daftar Monitoring Berkas"
      className="bg-white dark:bg-[#10172A] rounded-[20px] p-4 sm:p-6 shadow-card space-y-5"
    >
      <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[18px] font-bold text-slate-900 dark:text-slate-100">Daftar Monitoring Berkas</h2>
            <span
              id="badge-jumlah-tampil"
              className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-brand-blue text-[12px] font-bold tabular-nums"
            >
              {`${hasil.length.toLocaleString('id-ID')} berkas ditemukan`}
            </span>
          </div>
          <p id="ringkasan-saring-aktif" className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5">
            {bagianKet.length > 0
              ? `Menampilkan hasil saring (${bagianKet.join(' • ')})`
              : `Menampilkan seluruh ${totalSemuaBerkas.toLocaleString('id-ID')} berkas OPNAME.`}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full 2xl:w-auto">
          <select
            id="saring-urutan"
            value={modeUrut}
            onChange={(e) => onUbahUrutan(e.target.value as UrutanBerkas)}
            aria-label="Urutkan Daftar Berkas"
            className="col-span-2 sm:col-span-1 w-full sm:w-auto select-clean py-[11px] px-3 leading-4 rounded-xl bg-[#F4F7FB] dark:bg-[#131B31] border border-slate-200/80 dark:border-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue focus:bg-white dark:focus:bg-[#10172A] cursor-pointer"
          >
            <option value="DEFAULT">Urutan Bawaan</option>
            <option value="TERLAMA_POSISI">Urut: Terlama Tertahan</option>
            <option value="TGL_POSISI_TERBARU">Urut: Tgl Posisi Terbaru</option>
            <option value="TGL_POSISI_TERLAMA">Urut: Tgl Posisi Terlama</option>
            <option value="TGL_SPK_TERLAMA">Urut: Tgl SPK Terlama</option>
            <option value="NO_BERKAS_ASC">Urut: No. Berkas Ukur (A–Z)</option>
            <option value="NO_BERKAS_DESC">Urut: No. Berkas Ukur (Z–A)</option>
          </select>

          <button
            type="button"
            onClick={onHapusSemuaPilihan}
            className="h-10 px-3 sm:px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 text-[12.5px] font-semibold text-slate-600 dark:text-slate-300 transition-smooth whitespace-nowrap flex items-center justify-center"
          >
            Hapus Pilihan
          </button>
          <button
            type="button"
            onClick={onEksporExcel}
            className="h-10 px-3 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-semibold flex items-center justify-center gap-2 shadow-xs transition-smooth whitespace-nowrap"
          >
            <svg
              className="w-4 h-4 shrink-0"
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
            <span>Ekspor Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Bilah Saring Utama & Panel Filter Lanjutan */}
      <div className="space-y-3 pt-1">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-2.5 items-center">
          <div className="min-w-0 relative flex items-center h-11 bg-[#F4F7FB] dark:bg-[#131B31] rounded-xl px-3.5 border border-slate-200/70 dark:border-slate-700/60 focus-within:border-brand-blue focus-within:bg-white dark:focus-within:bg-[#10172A] transition-smooth">
            <svg
              className="w-4 h-4 text-slate-400 mr-2.5 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="text"
              id="table-search-input"
              value={kataKunci}
              onChange={(e) => onKataKunciChange(e.target.value)}
              placeholder="Saring no berkas, nama, desa, PU, PG..."
              className="w-full bg-transparent text-[13px] text-slate-700 dark:text-slate-200 placeholder-slate-400 focus:outline-none"
            />
          </div>

          <div className="shrink-0">
            <button
              type="button"
              id="btn-toggle-filter-lanjutan"
              aria-expanded={filterLanjutanTerbuka}
              aria-controls="panel-filter-lanjutan"
              onClick={() => setFilterLanjutanTerbuka((v) => !v)}
              className={`w-full h-11 px-4 rounded-xl border text-[12.5px] font-semibold flex items-center justify-center gap-2 transition-smooth whitespace-nowrap ${
                filterLanjutanTerbuka || jumlahFilterLanjutan > 0
                  ? 'bg-blue-50 dark:bg-blue-500/15 border-brand-blue/40 text-brand-blue'
                  : 'bg-[#F4F7FB] dark:bg-[#131B31] hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200/70 dark:border-slate-700/60 text-slate-700 dark:text-slate-200'
              }`}
            >
              <svg
                className="w-4 h-4 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"
                />
              </svg>
              <span>Filter Lanjutan</span>
              {jumlahFilterLanjutan > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-brand-blue text-white text-[10.5px] font-bold leading-none tabular-nums">
                  {jumlahFilterLanjutan}
                </span>
              )}
              <svg
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  filterLanjutanTerbuka ? 'rotate-180' : ''
                }`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>
        </div>

        {filterLanjutanTerbuka && (
          <div
            id="panel-filter-lanjutan"
            className="p-3.5 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <div className="min-w-0">
                <select
                  id="saring-status"
                  value={statusFilter}
                  onChange={(e) => onStatusChange(e.target.value)}
                  aria-label="Saring berdasarkan Status"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Status</option>
                  {STATUS_STANDAR_LIST.map((st) => (
                    <option key={st} value={st}>
                      {formatLabelStatus(st)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-nama-pu"
                  value={namaPUFilter}
                  onChange={(e) => onNamaPUChange(e.target.value)}
                  aria-label="Saring berdasarkan Nama PU"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Nama PU</option>
                  {opsiNamaPU.map(([namaPu, jml]) => (
                    <option key={namaPu} value={namaPu}>
                      {`${namaPu} (${jml.toLocaleString('id-ID')})`}
                    </option>
                  ))}
                  {jumlahTanpaPU > 0 && (
                    <option value="TANPA_PU">
                      {`Belum Ada Nama PU (${jumlahTanpaPU.toLocaleString('id-ID')})`}
                    </option>
                  )}
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-nama-pg"
                  value={namaPGFilter}
                  onChange={(e) => onNamaPGChange(e.target.value)}
                  aria-label="Saring berdasarkan Nama PG"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Nama PG</option>
                  {opsiNamaPG.map(([namaPg, jml]) => (
                    <option key={namaPg} value={namaPg}>
                      {`${namaPg} (${jml.toLocaleString('id-ID')})`}
                    </option>
                  ))}
                  {jumlahTanpaPG > 0 && (
                    <option value="TANPA_PG">
                      {`Belum Ada Nama PG (${jumlahTanpaPG.toLocaleString('id-ID')})`}
                    </option>
                  )}
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-verifikasi-korsub"
                  value={verifikasiKorsubFilter}
                  onChange={(e) => onVerifikasiKorsubChange(e.target.value)}
                  aria-label="Saring berdasarkan Verifikasi KORSUB"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Verifikasi KORSUB</option>
                  <option value="TEMATIK">
                    {`Korsub Tematik (${ringkasanKorsub.tematik.toLocaleString('id-ID')})`}
                  </option>
                  <option value="SURVEI">
                    {`Korsub Survei (${ringkasanKorsub.survei.toLocaleString('id-ID')})`}
                  </option>
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-kecamatan"
                  value={kecamatan}
                  onChange={(e) => onKecamatanChange(e.target.value)}
                  aria-label="Saring berdasarkan Kecamatan"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Kecamatan</option>
                  {opsiKecamatan.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-desa"
                  value={desaFilter}
                  onChange={(e) => onDesaChange(e.target.value)}
                  aria-label="Saring berdasarkan Nama Desa"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">
                    {kecamatan !== 'ALL' ? `Semua Desa (${kecamatan})` : 'Semua Desa'}
                  </option>
                  {opsiDesa.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-permohonan"
                  value={permohonan}
                  onChange={(e) => onPermohonanChange(e.target.value)}
                  aria-label="Saring berdasarkan Jenis Permohonan"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Jenis Permohonan</option>
                  {opsiPermohonan.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-petugas"
                  value={petugas}
                  onChange={(e) => onPetugasChange(e.target.value)}
                  aria-label="Saring berdasarkan Nama Petugas"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Petugas</option>
                  {opsiPetugas.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <select
                  id="saring-khusus"
                  value={kondisiKhusus}
                  onChange={(e) => onKondisiKhususChange(e.target.value)}
                  aria-label="Saring berdasarkan Kondisi Khusus"
                  className="select-clean w-full py-[10px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 text-[12.5px] leading-5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue transition-smooth cursor-pointer"
                >
                  <option value="ALL">Semua Kondisi</option>
                  <option value="SELESAI_LOKET_PHP">Selesai (LOKET &amp; PHP)</option>
                  <option value="BELUM_SELESAI_NON_LOKET_PHP">
                    Belum Selesai (Selain LOKET &amp; PHP)
                  </option>
                  <option value="BELUM_SETOR_PU">1. SPK &amp; Pengukuran (PU)</option>
                  <option value="PROSES_PG">2. Pemetaan (PG)</option>
                  <option value="VERIFIKASI_KORSUB">3. Verifikasi KORSUB (Tematik / Survei)</option>
                  <option value="ANTRE_KASI">4. Pemeriksaan &amp; Persetujuan Kasi</option>
                  <option value="KASI_BELUM_SELESAI">5. Siap Kirim (Pak Hari / SP BA / 307)</option>
                  <option value="DATA_JANGGAL">Tahun / Tanggal Janggal</option>
                  <option value="TIDAK_DI_UNGGAHAN">Tidak Ada di Unggahan Terakhir</option>
                  <option value="BERKAS_GANDA">Berkas Ganda</option>
                </select>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/60">
              <PeriodeBulanFilter
                bulanDari={periodeBulanDari}
                bulanSampai={periodeBulanSampai}
                tahunTersedia={tahunTersedia}
                onChangePeriode={onPeriodeBulanChange}
              />
            </div>
          </div>
        )}

        {/* Strip chip filter aktif agar mudah dipantau dan di-reset */}
        {bagianKet.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-500/15 border border-blue-200/70 dark:border-blue-400/30 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-600 dark:text-slate-300 mr-1">Filter aktif:</span>
              {bagianKet.map((item) => (
                <span
                  key={item}
                  className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#10172A] border border-blue-200 dark:border-blue-400/30 text-brand-blue font-semibold text-[11.5px]"
                >
                  {item}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={onHapusSemuaPilihan}
              className="text-[11.5px] font-bold text-rose-600 dark:text-rose-400 hover:underline shrink-0"
            >
              Reset Semua
            </button>
          </div>
        )}
      </div>

      {/* Bilah Berkas Disematkan (tetap tampil di atas saat digeser ke bawah) */}
      <StickyPinnedDock
        id="pantau-sticky-pinned"
        items={pinnedDockItems}
        judul="Berkas Disematkan"
        variant="sticky-page"
        onUnpin={togglePin}
        onClearAll={clearPins}
      />

      {/* Bilah Geser Horizontal Kolom */}
      {hasilTerpin.length > 0 && maxScrollX > 0 && (
        <div
          id="pantau-scroll-controls"
          className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 text-xs"
        >
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-semibold">
            <svg
              className="w-4 h-4 text-brand-blue shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M7 16l-4-4m0 0l4-4m-4 4h18m-4-4l4 4m0 0l-4 4"
              />
            </svg>
            <span>Geser Kolom</span>
            <span className="md:hidden text-[11px] text-slate-400 font-normal">
              • Ketuk baris untuk rincian
            </span>
            <span className="hidden md:inline text-slate-400 font-normal">
              • Tarik tabel atau geser bilah untuk melihat seluruh kolom
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto sm:ml-auto">
            <button
              type="button"
              id="btn-scroll-left"
              onClick={() => geserHorizontal(-360)}
              disabled={scrollLeft <= 1}
              aria-label="Geser kolom ke kiri"
              className="w-8 h-8 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition-smooth shrink-0"
            >
              ←
            </button>

            <input
              id="pantau-scroll-slider"
              type="range"
              min={0}
              max={maxScrollX}
              value={Math.min(scrollLeft, maxScrollX)}
              onChange={(e) => {
                if (scrollRef.current) {
                  scrollRef.current.scrollLeft = Number(e.target.value);
                }
              }}
              aria-label="Geser posisi horizontal kolom tabel"
              className="flex-1 min-w-0 sm:flex-none sm:w-44 md:w-56 accent-brand-blue cursor-pointer"
            />

            <button
              type="button"
              id="btn-scroll-right"
              onClick={() => geserHorizontal(360)}
              disabled={scrollLeft >= maxScrollX - 1}
              aria-label="Geser kolom ke kanan"
              className="w-8 h-8 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition-smooth"
            >
              →
            </button>

            <button
              type="button"
              id="btn-scroll-jump"
              onClick={() => lompatHorizontal(scrollLeft < maxScrollX / 2 ? maxScrollX : 0)}
              className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:text-brand-blue hover:border-brand-blue/30 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap transition-smooth"
            >
              {scrollLeft < maxScrollX / 2 ? 'Ke Kanan ⇥' : '⇤ Ke Awal'}
            </button>
          </div>
        </div>
      )}

      {/* Tabel Daftar Berkas */}
      <div
        ref={scrollRef}
        id="pantau-table-scroll"
        onScroll={syncScrollMetrics}
        onMouseDown={handleTableMouseDown}
        className={`isolate overflow-auto max-h-[68vh] sm:max-h-[72vh] border border-slate-200/80 dark:border-slate-700/60 rounded-2xl bg-white dark:bg-[#10172A] ${
          maxScrollX > 0 ? (isDragging ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
        }`}
      >
        <table className="w-full text-left border-collapse table-freeze-header">
          <thead id="thead-berkas">
            <tr className="bg-[#F7F9FC] dark:bg-[#162038] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <th
                scope="col"
                aria-sort={
                  modeUrut === 'NO_BERKAS_ASC'
                    ? 'ascending'
                    : modeUrut === 'NO_BERKAS_DESC'
                    ? 'descending'
                    : 'none'
                }
                className="py-3 px-3 min-w-[152px] md:min-w-[180px] align-middle sticky-col-left bg-[#F7F9FC] dark:bg-[#162038] border-b border-r border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-300"
              >
                {renderSortHeaderTrigger(
                  'sort-col-no-berkas',
                  'no-berkas',
                  'No. Berkas Ukur',
                  modeUrut === 'NO_BERKAS_ASC'
                    ? 'A–Z'
                    : modeUrut === 'NO_BERKAS_DESC'
                    ? 'Z–A'
                    : null,
                  'Klik untuk memilih urutan No. Berkas Ukur',
                  true
                )}
              </th>
              <th scope="col" className="py-3 px-3 min-w-[180px] align-middle border-b border-slate-200 dark:border-slate-700/70">
                NAMA PEMOHON/KUASA
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                DESA
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                KECAMATAN
              </th>
              <th scope="col" className="py-3 px-3 min-w-[200px] align-middle border-b border-slate-200 dark:border-slate-700/70">
                JENIS PERMOHONAN
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                Nama PU
              </th>
              <th
                scope="col"
                aria-sort={modeUrut === 'TGL_SPK_TERLAMA' ? 'ascending' : 'none'}
                className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70"
              >
                {renderSortHeaderTrigger(
                  'sort-col-tgl-spk',
                  'tgl-spk',
                  'Tanggal SPK',
                  modeUrut === 'TGL_SPK_TERLAMA' ? 'Terlama' : null,
                  'Klik untuk memilih urutan Tanggal SPK'
                )}
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                TGL Setor PU
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                Nama PG &amp; Entry SU
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                Korsub Tematik
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                Korsub Survei
              </th>
              <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                Kasi
              </th>
              <th
                scope="col"
                aria-sort={modeUrut === 'TERLAMA_POSISI' ? 'descending' : 'none'}
                className="py-3 px-3 min-w-[170px] align-middle border-b border-slate-200 dark:border-slate-700/70"
              >
                {renderSortHeaderTrigger(
                  'sort-col-status-posisi',
                  'status-posisi',
                  'Status & Posisi',
                  modeUrut === 'TERLAMA_POSISI' ? 'Tertahan' : null,
                  'Klik untuk memilih urutan Status & Posisi'
                )}
              </th>
              <th
                scope="col"
                aria-sort={
                  modeUrut === 'TGL_POSISI_TERBARU'
                    ? 'descending'
                    : modeUrut === 'TGL_POSISI_TERLAMA'
                    ? 'ascending'
                    : 'none'
                }
                className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70"
              >
                {renderSortHeaderTrigger(
                  'sort-col-tgl-posisi',
                  'tgl-posisi',
                  'TANGGAL POSISI',
                  modeUrut === 'TGL_POSISI_TERBARU'
                    ? 'Terbaru'
                    : modeUrut === 'TGL_POSISI_TERLAMA'
                    ? 'Terlama'
                    : null,
                  'Klik untuk memilih urutan Tanggal Posisi'
                )}
              </th>
              {bolehLihatKet && (
                <th scope="col" className="py-3 px-3 min-w-[200px] align-middle border-b border-slate-200 dark:border-slate-700/70">
                  KETERANGAN
                </th>
              )}
              <th
                scope="col"
                className="py-3 px-3 align-middle sticky-col-right bg-[#F7F9FC] dark:bg-[#162038] border-l border-b border-slate-200 dark:border-slate-700/70 text-right"
              >
                Rincian
              </th>
            </tr>
          </thead>
          <tbody id="tbody-berkas" className="divide-y divide-slate-100 dark:divide-slate-800 text-[12.5px] text-slate-800 dark:text-slate-100">
            {hasilTerpin.length > 0 &&
              irisan.map((b) => {
                const badgeClass = gayaLencanaStatus(b.statusStandar);
                const noBerkasTampil = b.noBerkasUkur || b.nonUkur || b.berkas;
                const disematkan = isPinned(b.id);
                const infoPosisi =
                  b.statusStandar === 'Diproses SPP'
                    ? `Dipegang oleh ${b.petugas}`
                    : b.posisiAsli || '(Kosong)';

                const lencanaAnomali =
                  b.tahunJanggal ||
                  b.tanggalJanggal ||
                  b.berkasGanda ||
                  b.tidakDiUnggahanTerakhir ? (
                    <div className="flex flex-col items-start gap-1 mt-1.5">
                      {b.tahunJanggal && (
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30">
                          Tahun Janggal
                        </span>
                      )}
                      {b.tanggalJanggal && (
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-orange-50 dark:bg-orange-500/15 text-orange-800 dark:text-orange-300 border border-orange-200 dark:border-orange-400/30">
                          Tanggal Janggal
                        </span>
                      )}
                      {b.berkasGanda && (
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-blue-400/30">
                          Berkas Ganda
                        </span>
                      )}
                      {b.tidakDiUnggahanTerakhir && (
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/70">
                          Tidak ada di unggahan terakhir
                        </span>
                      )}
                    </div>
                  ) : null;

                return (
                  <tr
                    key={b.id}
                    data-pinned-row={disematkan ? 'true' : undefined}
                    onClick={() => {
                      if (dragStateRef.current.dragged) return;
                      onBukaRincian(b.id);
                    }}
                    className={`cursor-pointer transition-smooth group ${
                      disematkan
                        ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25'
                        : 'hover:bg-blue-50/40 dark:hover:bg-blue-500/12'
                    }`}
                  >
                    <td
                      className={`py-3 px-3 min-w-[152px] md:min-w-[180px] align-top sticky-col-left border-r border-slate-100 dark:border-slate-800 font-bold ${
                        disematkan
                          ? 'bg-[#FFFBEB] dark:bg-[#231D10] group-hover:bg-[#FEF3C7] dark:group-hover:bg-[#2D2412]'
                          : 'bg-white dark:bg-[#10172A] group-hover:bg-[#F5F9FF] dark:group-hover:bg-[#152038]'
                      } ${
                        b.tahunJanggal ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'
                      } tabular-nums whitespace-nowrap`}
                    >
                      <div className="flex items-center gap-1.5">
                        <PinRowButton
                          pinned={disematkan}
                          itemKey={b.id}
                          label={noBerkasTampil}
                          size="xs"
                          onToggle={() => togglePin(b.id)}
                        />
                        <span className="group-hover:text-brand-blue transition-smooth">
                          {noBerkasTampil}
                        </span>
                        {disematkan && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-400/40 text-[9.5px] font-extrabold text-amber-800 dark:text-amber-300 uppercase tracking-wide">
                            Pin
                          </span>
                        )}
                        {b.tahunJanggal && (
                          <span
                            className="text-[10px] text-amber-600 dark:text-amber-400 font-bold"
                            title="Tahun Janggal"
                          >
                            ●
                          </span>
                        )}
                      </div>
                      {lencanaAnomali}
                    </td>
                    <td className="py-3 px-3 align-top font-semibold text-slate-900 dark:text-slate-100 min-w-[180px]">
                      {b.nama}
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">{b.desa || '-'}</td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">{b.kecamatanAsli || b.kecamatan}</td>
                    <td className="py-3 px-3 align-top min-w-[200px] max-w-xs">
                      <span className="line-clamp-2">{b.permohonan}</span>
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">{b.namaPU || '-'}</td>
                    <td className="py-3 px-3 align-top">{renderSelTanggalTeks(b.tglSPKISO)}</td>
                    <td className="py-3 px-3 align-top">{renderSelTanggalTeks(b.tglSetorPUISO)}</td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">{b.namaPG || '-'}</td>
                    <td className="py-3 px-3 align-top">{renderSelTanggalTeks(b.korsubTematikISO)}</td>
                    <td className="py-3 px-3 align-top">{renderSelTanggalTeks(b.korsubSurveiISO)}</td>
                    <td className="py-3 px-3 align-top">{renderSelTanggalTeks(b.kasiISO)}</td>
                    <td className="py-3 px-3 align-top min-w-[170px] whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-bold border ${badgeClass}`}
                        title={b.posisiAsli || '-'}
                      >
                        {formatLabelStatus(b.statusStandar)}
                      </span>
                      <div className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                        {infoPosisi}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">{renderSelTanggalTeks(b.tanggalPosisiISO)}</td>
                    {bolehLihatKet && (
                      <td className="py-3 px-3 align-top min-w-[200px] max-w-xs text-slate-600 dark:text-slate-300">
                        <span className="line-clamp-2">{b.keterangan || '-'}</span>
                      </td>
                    )}
                    <td
                      className={`py-3 px-3 align-top sticky-col-right border-l border-slate-100 dark:border-slate-800 text-right whitespace-nowrap ${
                        disematkan
                          ? 'bg-[#FFFBEB] dark:bg-[#231D10] group-hover:bg-[#FEF3C7] dark:group-hover:bg-[#2D2412]'
                          : 'bg-white dark:bg-[#10172A] group-hover:bg-[#F5F9FF] dark:group-hover:bg-[#152038]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-blue group-hover:translate-x-0.5 transition-smooth">
                        <span>Lihat</span>
                        <svg
                          className="w-4 h-4"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </span>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      {/* Paginasi */}
      {hasil.length > UKURAN_HALAMAN && (
        <div
          id="pagination-bar"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 text-xs text-slate-600 dark:text-slate-300"
        >
          <p id="pagination-info" className="font-medium tabular-nums text-center sm:text-left">
            {`Menampilkan ${(mulai + 1).toLocaleString('id-ID')}–${selesaiIdx.toLocaleString(
              'id-ID'
            )} dari ${hasil.length.toLocaleString('id-ID')} berkas`}
          </p>
          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            <button
              type="button"
              id="btn-prev-page"
              onClick={() => handlePageDelta(-1)}
              disabled={pageSafe <= 1}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-smooth"
            >
              ← Sebelumnya
            </button>
            <span
              id="pagination-page-label"
              className="px-3 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] font-bold text-slate-800 dark:text-slate-100 tabular-nums"
            >
              {`${pageSafe} / ${totalHalaman}`}
            </span>
            <button
              type="button"
              id="btn-next-page"
              onClick={() => handlePageDelta(1)}
              disabled={pageSafe >= totalHalaman}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-smooth"
            >
              Berikutnya →
            </button>
          </div>
        </div>
      )}

      {hasil.length === 0 && (
        <div id="empty-state-berkas" className="py-12 text-center space-y-3">
          <p className="text-[16px] font-bold text-slate-900 dark:text-slate-100">
            Tidak ada berkas yang sesuai dengan pilihan saring Anda
          </p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Coba ubah kata kunci pencarian atau tekan tombol di bawah untuk menampilkan kembali
            seluruh daftar berkas.
          </p>
          <button
            type="button"
            onClick={onHapusSemuaPilihan}
            className="px-4 py-2 rounded-xl bg-brand-blue text-white text-xs font-semibold shadow-blue-glow"
          >
            Tampilkan Semua Berkas
          </button>
        </div>
      )}

      {typeof document !== 'undefined' &&
        openSortMenu &&
        createPortal(
          <div
            id={`sort-menu-${openSortMenu.key}`}
            ref={sortMenuRef}
            role="menu"
            aria-label={KOLOM_URUT_MENU[openSortMenu.key].judul}
            style={{
              position: 'fixed',
              top: openSortMenu.top,
              left: openSortMenu.left,
              width: SORT_MENU_WIDTH,
            }}
            className="z-50 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/90 dark:border-slate-700/70 shadow-lg py-1.5 text-left"
          >
            <div className="px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
              {KOLOM_URUT_MENU[openSortMenu.key].judul}
            </div>
            <div className="py-1">
              {KOLOM_URUT_MENU[openSortMenu.key].opsi.map((opt) => {
                const aktif = modeUrut === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="menuitem"
                    data-sort-option={opt.value}
                    onClick={() => {
                      onUbahUrutan(opt.value);
                      setOpenSortMenu(null);
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-smooth ${
                      opt.value === 'DEFAULT' ? 'border-t border-slate-100 dark:border-slate-800 mt-1 pt-2' : ''
                    } ${
                      aktif
                        ? 'bg-blue-50/80 dark:bg-blue-500/15 text-brand-blue'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                      <span
                        className={`block text-[10.5px] leading-tight mt-0.5 ${
                          aktif ? 'text-brand-blue/80' : 'text-slate-400'
                        }`}
                      >
                        {opt.desc}
                      </span>
                    </span>
                    {aktif && (
                      <svg
                        className="w-4 h-4 text-brand-blue shrink-0"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
