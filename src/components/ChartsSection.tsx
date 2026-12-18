'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BULAN_ID, BULAN_PANJANG, STATUS_STANDAR_LIST } from '@/data/constants';
import {
  adalahStatusTuntas,
  adalahTanggalISOValid,
  formatLabelStatus,
  formatPersen,
  formatRentangBulanTeks,
} from '@/lib/berkas-engine';
import type { BerkasRecord, RentangGrafik, StatistikData } from '@/types/simon';

interface ChartsSectionProps {
  stats: StatistikData;
  dataUntukTren: BerkasRecord[];
  grafikTampil: boolean;
  tampilkanHeaderToggle?: boolean;
  statusFilter: string;
  kartuKpiAktif: string | null;
  irisanDonatAktif: string | null;
  donatSegmenDipilih: string;
  bulanPosisiFilter: string | null;
  periodeBulanDari: string;
  periodeBulanSampai: string;
  rentangGrafikTren: RentangGrafik;
  garisTotalTampil: boolean;
  garisSelesaiTampil: boolean;
  garisAktifTampil: boolean;
  onToggleGrafik?: () => void;
  onPilihStatusStrip: (status: string) => void;
  onUbahRentangTren: (rentang: RentangGrafik) => void;
  onToggleGarisTren: (jenis: 'total' | 'selesai' | 'aktif') => void;
  onKlikBulanTren: (ym: string) => void;
  onHapusFocusTren: () => void;
  onPilihIrisanDonat: (kode: string) => void;
}

const WARNA_DOT_STRIP: Record<string, string> = {
  'Diproses SPP': 'bg-blue-500',
  '307': 'bg-cyan-500',
  LOKET: 'bg-[#4C3277]',
  PHP: 'bg-emerald-500',
  'SP BA': 'bg-indigo-500',
  Disurati: 'bg-amber-500',
  Ditutup: 'bg-slate-400',
  Bermasalah: 'bg-rose-500',
  Lainnya: 'bg-purple-500',
};

interface RingSlotGeometry {
  r: number;
  strokeWidth: number;
  badgeY: number;
  icon: 'chevron-right' | 'chevrons-right' | 'chevron-up';
}

interface RingItemConfig extends RingSlotGeometry {
  kode: string;
  label: string;
  jumlah: number;
  textColor: string;
  denomColor: string;
  trackColor: string;
  gradId: string;
  gradStops: [string, string, string];
  badgeColor: string;
  iconColor: string;
}

const RING_SLOTS: readonly RingSlotGeometry[] = [
  { r: 90, strokeWidth: 18, badgeY: 20, icon: 'chevron-right' },
  { r: 66, strokeWidth: 18, badgeY: 44, icon: 'chevrons-right' },
  { r: 42, strokeWidth: 18, badgeY: 68, icon: 'chevron-up' },
];

function renderRingBadgeIcon(
  icon: RingSlotGeometry['icon'],
  color: string
): React.ReactNode {
  if (icon === 'chevron-right') {
    return (
      <path
        d="M -1.5 -3 L 2 0 L -1.5 3"
        fill="none"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  if (icon === 'chevrons-right') {
    return (
      <path
        d="M -3.2 -2.6 L -0.4 0 L -3.2 2.6 M 0.6 -2.6 L 3.4 0 L 0.6 2.6"
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  return (
    <path
      d="M -3 1.6 L 0 -1.8 L 3 1.6"
      fill="none"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

export default function ChartsSection({
  stats,
  dataUntukTren,
  grafikTampil,
  tampilkanHeaderToggle = true,
  statusFilter,
  kartuKpiAktif,
  irisanDonatAktif,
  bulanPosisiFilter,
  periodeBulanDari,
  periodeBulanSampai,
  rentangGrafikTren,
  garisTotalTampil,
  garisSelesaiTampil,
  garisAktifTampil,
  onToggleGrafik,
  onPilihStatusStrip,
  onUbahRentangTren,
  onToggleGarisTren,
  onKlikBulanTren,
  onHapusFocusTren,
  onPilihIrisanDonat,
}: ChartsSectionProps) {
  const [modeRing, setModeRing] = useState<'UTAMA' | 'LAINNYA'>('UTAMA');
  const [hoveredRing, setHoveredRing] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen && !menuOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (dropdownOpen && dropdownRef.current && !dropdownRef.current.contains(target)) {
        setDropdownOpen(false);
      }
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen, menuOpen]);

  useEffect(() => {
    if (
      irisanDonatAktif === 'DISURATI_TUTUP' ||
      irisanDonatAktif === 'SP_BA_307' ||
      irisanDonatAktif === 'MASALAH_LAIN'
    ) {
      setModeRing('LAINNYA');
    } else if (
      irisanDonatAktif === 'SPP' ||
      irisanDonatAktif === 'PHP' ||
      irisanDonatAktif === 'LOKET'
    ) {
      setModeRing('UTAMA');
    }
  }, [irisanDonatAktif]);

  const sppCount = stats.perStatus['Diproses SPP'] || 0;
  const phpCount = stats.perStatus['PHP'] || 0;
  const loketCount = stats.perStatus['LOKET'] || 0;
  const disuratiTutupCount =
    (stats.perStatus['Disurati'] || 0) + (stats.perStatus['Ditutup'] || 0);
  const spBa307Count = (stats.perStatus['SP BA'] || 0) + (stats.perStatus['307'] || 0);
  const masalahLainCount =
    (stats.perStatus['Bermasalah'] || 0) + (stats.perStatus['Lainnya'] || 0);
  const selesaiGroupCount = loketCount + phpCount;
  const totalUtama = sppCount + phpCount + loketCount;
  const totalLainnya = disuratiTutupCount + spBa307Count + masalahLainCount;

  // Chip filter aktif grafik
  const partsChip: string[] = [];
  if (statusFilter !== 'ALL') {
    partsChip.push(`Status: ${formatLabelStatus(statusFilter)}`);
  } else if (kartuKpiAktif && kartuKpiAktif !== 'ALL') {
    const labelKpi: Record<string, string> = {
      SPP: `Proses SPP (${sppCount.toLocaleString('id-ID')})`,
      DISURATI_TUTUP: `Disurati & Ditutup (${disuratiTutupCount.toLocaleString('id-ID')})`,
      SELESAI_GROUP: `Selesai (${selesaiGroupCount.toLocaleString('id-ID')})`,
      BELUM_SELESAI: 'Belum Selesai',
    };
    partsChip.push(labelKpi[kartuKpiAktif] || 'Semua');
  } else if (irisanDonatAktif) {
    const labelDonat: Record<string, string> = {
      SPP: 'Proses SPP',
      PHP: 'PHP',
      LOKET: 'LOKET',
      DISURATI_TUTUP: 'Disurati & Ditutup',
      SP_BA_307: 'SP BA & 307',
      MASALAH_LAIN: 'Bermasalah & Lainnya',
    };
    partsChip.push(labelDonat[irisanDonatAktif] || irisanDonatAktif);
  }
  if (bulanPosisiFilter && /^\d{4}-\d{2}$/.test(bulanPosisiFilter)) {
    const [th, bl] = bulanPosisiFilter.split('-');
    const nmBln = `${BULAN_ID[Number(bl) - 1] || bl} ${th}`;
    partsChip.push(`Bulan: ${nmBln}`);
  }
  const teksPeriodeChip = formatRentangBulanTeks(periodeBulanDari, periodeBulanSampai, true);
  if (teksPeriodeChip) {
    partsChip.push(`Periode: ${teksPeriodeChip}`);
  }

  // Hitung seri bulanan grafik tren
  const petaBulan = new Map<
    string,
    { ym: string; tahun: number; bulan: number; total: number; selesai: number; aktif: number }
  >();
  dataUntukTren.forEach((b) => {
    if (!adalahTanggalISOValid(b.tanggalPosisiISO)) return;
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(b.tanggalPosisiISO);
    if (!m) return;
    const ym = `${m[1]}-${m[2]}`;
    if (!petaBulan.has(ym)) {
      petaBulan.set(ym, {
        ym,
        tahun: Number(m[1]),
        bulan: Number(m[2]) - 1,
        total: 0,
        selesai: 0,
        aktif: 0,
      });
    }
    const e = petaBulan.get(ym)!;
    e.total += 1;
    if (adalahStatusTuntas(b.statusStandar)) e.selesai += 1;
    else e.aktif += 1;
  });

  let seri = Array.from(petaBulan.values()).sort((a, b) => a.ym.localeCompare(b.ym));
  if (rentangGrafikTren === '6B' && seri.length > 6) seri = seri.slice(-6);

  const seriUntukSkala = seri.map((s) =>
    Math.max(
      garisTotalTampil ? s.total : 0,
      garisSelesaiTampil ? s.selesai : 0,
      garisAktifTampil ? s.aktif : 0
    )
  );
  const maxRaw = Math.max(...seriUntukSkala, 4);
  const stepBase = maxRaw > 50 ? 10 : 1;
  const stepY = Math.ceil(maxRaw / 5 / stepBase) * stepBase || 1;
  const yMax = stepY * 5;
  const xStart = 68;
  const xEnd = 678;
  const yTop = 20;
  const yBottom = 220;
  const satuTahunSama = new Set(seri.map((s) => s.tahun)).size === 1;

  const titik = seri.map((s, idx) => {
    const x =
      seri.length === 1
        ? (xStart + xEnd) / 2
        : xStart + ((xEnd - xStart) * idx) / (seri.length - 1);
    const yTotal = yBottom - (s.total / yMax) * (yBottom - yTop);
    const ySelesai = yBottom - (s.selesai / yMax) * (yBottom - yTop);
    const yAktif = yBottom - (s.aktif / yMax) * (yBottom - yTop);
    const label =
      seri.length > 8 && satuTahunSama
        ? BULAN_ID[s.bulan]
        : `${BULAN_ID[s.bulan]} ${String(s.tahun).slice(-2)}`;
    const namaPanjang = `${BULAN_PANJANG[s.bulan]} ${s.tahun}`;
    return { ...s, x, yTotal, ySelesai, yAktif, label, namaPanjang };
  });

  const buatPathLinear = (
    pts: typeof titik,
    keyY: 'yTotal' | 'ySelesai' | 'yAktif'
  ): string => {
    if (pts.length === 0) return '';
    if (pts.length === 1) {
      return `M ${(pts[0].x - 24).toFixed(1)} ${pts[0][keyY].toFixed(1)} L ${(pts[0].x + 24).toFixed(1)} ${pts[0][keyY].toFixed(1)}`;
    }
    return pts
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt[keyY].toFixed(1)}`)
      .join(' ');
  };

  const dMasuk = buatPathLinear(titik, 'yTotal');
  const dSelesai = buatPathLinear(titik, 'ySelesai');
  const dAktif = buatPathLinear(titik, 'yAktif');
  const dArea =
    titik.length > 1
      ? `${dMasuk} L ${titik[titik.length - 1].x.toFixed(1)} ${yBottom} L ${titik[0].x.toFixed(1)} ${yBottom} Z`
      : '';

  const titikFokus =
    titik.length > 0
      ? (bulanPosisiFilter && titik.find((t) => t.ym === bulanPosisiFilter)) ||
        titik[titik.length - 1]
      : null;

  const yAnchor = titikFokus
    ? garisTotalTampil
      ? titikFokus.yTotal
      : garisAktifTampil
      ? titikFokus.yAktif
      : titikFokus.ySelesai
    : 0;

  const boxW = 190;
  const boxH = 80;
  const boxX = titikFokus ? Math.min(Math.max(titikFokus.x - boxW / 2, 12), 720 - boxW - 12) : 0;
  const tipX = titikFokus ? Math.min(Math.max(titikFokus.x, boxX + 14), boxX + boxW - 14) : 0;
  const letakDiBawah = yAnchor < 108;
  const boxY = letakDiBawah ? yAnchor + 14 : yAnchor - boxH - 12;
  const triPts = letakDiBawah
    ? `${tipX - 6},${boxY} ${tipX},${boxY - 7} ${tipX + 6},${boxY}`
    : `${tipX - 6},${boxY + boxH} ${tipX},${boxY + boxH + 7} ${tipX + 6},${boxY + boxH}`;
  const hitWidth = titik.length > 1 ? Math.max(28, (xEnd - xStart) / titik.length) : 120;

  const periodLabel =
    titik.length === 0
      ? 'Tidak ada data'
      : titik[0].namaPanjang === titik[titik.length - 1].namaPanjang
      ? titik[0].namaPanjang
      : `${titik[0].namaPanjang} – ${titik[titik.length - 1].namaPanjang}`;

  const clickHintText =
    titik.length === 0
      ? 'Ubah filter untuk melihat tren bulanan'
      : bulanPosisiFilter && titikFokus && titik.some((t) => t.ym === bulanPosisiFilter)
      ? tampilkanHeaderToggle
        ? `Tabel disaring ke ${titikFokus.namaPanjang} (klik lagi untuk lepas)`
        : `Fokus pada ${titikFokus.namaPanjang} (klik lagi untuk lepas)`
      : tampilkanHeaderToggle
      ? 'Klik bulan pada grafik untuk menyaring tabel'
      : 'Klik bulan pada grafik untuk menyorot & saring';

  // Cincin Komposisi Status (Activity Rings)
  const ringsUtama: RingItemConfig[] = [
    {
      ...RING_SLOTS[0],
      kode: 'SPP',
      label: 'Proses SPP',
      jumlah: sppCount,
      textColor: '#FF7A45',
      denomColor: '#F29B76',
      trackColor: '#231A22',
      gradId: 'ringGradOuterUtama',
      gradStops: ['#B83416', '#EA5324', '#FF7A45'],
      badgeColor: '#F56E3D',
      iconColor: '#FFFFFF',
    },
    {
      ...RING_SLOTS[1],
      kode: 'PHP',
      label: 'PHP',
      jumlah: phpCount,
      textColor: '#2AE097',
      denomColor: '#6EE7B7',
      trackColor: '#142628',
      gradId: 'ringGradMiddleUtama',
      gradStops: ['#0A7853', '#13B87A', '#2CE099'],
      badgeColor: '#1BC483',
      iconColor: '#FFFFFF',
    },
    {
      ...RING_SLOTS[2],
      kode: 'LOKET',
      label: 'LOKET',
      jumlah: loketCount,
      textColor: '#A594FF',
      denomColor: '#C4B5FD',
      trackColor: '#1D1B32',
      gradId: 'ringGradInnerUtama',
      gradStops: ['#5341B8', '#7B68E8', '#A594FF'],
      badgeColor: '#8D7AF5',
      iconColor: '#FFFFFF',
    },
  ];

  const ringsLainnya: RingItemConfig[] = [
    {
      ...RING_SLOTS[0],
      kode: 'DISURATI_TUTUP',
      label: 'Disurati & Ditutup',
      jumlah: disuratiTutupCount,
      textColor: '#FBBF24',
      denomColor: '#FCD34D',
      trackColor: '#262118',
      gradId: 'ringGradOuterLainnya',
      gradStops: ['#B45309', '#F59E0B', '#FBBF24'],
      badgeColor: '#FBBF24',
      iconColor: '#0D1126',
    },
    {
      ...RING_SLOTS[1],
      kode: 'SP_BA_307',
      label: 'SP BA & 307',
      jumlah: spBa307Count,
      textColor: '#38BDF8',
      denomColor: '#7DD3FC',
      trackColor: '#142431',
      gradId: 'ringGradMiddleLainnya',
      gradStops: ['#0369A1', '#0EA5E9', '#38BDF8'],
      badgeColor: '#38BDF8',
      iconColor: '#0D1126',
    },
    {
      ...RING_SLOTS[2],
      kode: 'MASALAH_LAIN',
      label: 'Bermasalah & Lainnya',
      jumlah: masalahLainCount,
      textColor: '#FB7185',
      denomColor: '#FDA4AF',
      trackColor: '#291724',
      gradId: 'ringGradInnerLainnya',
      gradStops: ['#BE123C', '#F43F5E', '#FB7185'],
      badgeColor: '#F43F5E',
      iconColor: '#FFFFFF',
    },
  ];

  const activeRings = modeRing === 'UTAMA' ? ringsUtama : ringsLainnya;
  const ringDenominator = modeRing === 'UTAMA' ? stats.total : totalLainnya;
  const ringDenomSuffix = modeRing === 'UTAMA' ? 'berkas' : 'lainnya';
  const allRings = [...ringsUtama, ...ringsLainnya];
  const activeFilterRing = irisanDonatAktif
    ? allRings.find((r) => r.kode === irisanDonatAktif) || null
    : null;
  const hoveredInView =
    hoveredRing && activeRings.some((r) => r.kode === hoveredRing) ? hoveredRing : null;
  const activeInView =
    irisanDonatAktif && activeRings.some((r) => r.kode === irisanDonatAktif)
      ? irisanDonatAktif
      : null;
  const focusKode = hoveredInView || activeInView;
  const focusedRingInView = focusKode
    ? activeRings.find((r) => r.kode === focusKode) || null
    : null;

  const ringSubtitle =
    stats.total === 0
      ? 'Belum ada data berkas OPNAME yang tersedia untuk ditampilkan.'
      : activeFilterRing
      ? tampilkanHeaderToggle
        ? `Menyaring tabel ke ${activeFilterRing.label} (${activeFilterRing.jumlah.toLocaleString('id-ID')} berkas). Klik lagi untuk lepas.`
        : `Menyaring grafik ke ${activeFilterRing.label} (${activeFilterRing.jumlah.toLocaleString('id-ID')} berkas). Klik lagi untuk lepas.`
      : modeRing === 'UTAMA'
      ? 'Proporsi berkas Proses SPP, selesai PHP, dan selesai LOKET dari total berkas. Klik ring untuk saring.'
      : 'Kelompok status tambahan: Disurati & Ditutup, SP BA & 307, serta Bermasalah. Klik ring untuk saring.';

  const miniSeri = seri.slice(-14);
  const maxMiniTotal = Math.max(...miniSeri.map((m) => m.total), 1);
  const maxMiniSelesai = Math.max(...miniSeri.map((m) => m.selesai), 1);
  const sparkPoints =
    miniSeri.length >= 2
      ? miniSeri.map((m, idx) => ({
          x: 4 + (idx / (miniSeri.length - 1)) * 100,
          y: 34 - (m.selesai / maxMiniSelesai) * 26,
        }))
      : [];
  const sparkLineD =
    sparkPoints.length >= 2
      ? sparkPoints
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ')
      : '';
  const sparkAreaD =
    sparkPoints.length >= 2
      ? `${sparkLineD} L ${sparkPoints[sparkPoints.length - 1].x.toFixed(1)} 38 L ${sparkPoints[0].x.toFixed(1)} 38 Z`
      : '';
  const lastSparkPt = sparkPoints.length >= 2 ? sparkPoints[sparkPoints.length - 1] : null;

  return (
    <>
      {tampilkanHeaderToggle && (
        <div id="bar-kontrol-grafik" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span className="w-1.5 h-4 rounded-full bg-brand-blue" />
            <span id="lbl-status-seksi-grafik">
              {grafikTampil
                ? 'Grafik & Filter Cepat Status'
                : 'Grafik & filter cepat status disembunyikan'}
            </span>
          </div>
          <button
            type="button"
            id="btn-toggle-grafik"
            onClick={onToggleGrafik}
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#10172A] hover:bg-slate-50 dark:hover:bg-[#162038] border border-slate-200/80 dark:border-slate-700/70 shadow-xs text-[12px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 shrink-0 w-fit transition-smooth"
          >
            <svg
              className="w-4 h-4 text-brand-blue"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18M7 14l4-4 4 4 5-6" />
            </svg>
            <span id="lbl-toggle-grafik">
              {grafikTampil ? 'Sembunyikan Grafik' : 'Tampilkan Grafik'}
            </span>
          </button>
        </div>
      )}

      {(!tampilkanHeaderToggle || grafikTampil) && (
        <div id="grafik-collapsible-area" className="space-y-6">
          {/* Strip Filter Status */}
          <section
            id="section-status-strip"
            aria-label="Pilihan Filter Status Grafik"
            className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-3.5 sm:px-5 shadow-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2" id="status-breakdown-strip">
                {STATUS_STANDAR_LIST.map((st) => {
                  const aktif = statusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onPilihStatusStrip(st)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 border transition-smooth ${
                        aktif
                          ? 'bg-brand-blue text-white border-brand-blue shadow-xs'
                          : 'bg-[#F7F9FC] dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-slate-700/60'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${aktif ? 'bg-white' : WARNA_DOT_STRIP[st]}`}
                      />
                      <span>{formatLabelStatus(st)}</span>
                    </button>
                  );
                })}
              </div>
              <span className="text-[11.5px] font-medium text-slate-400 hidden xl:inline shrink-0">
                {tampilkanHeaderToggle
                  ? 'Klik status untuk saring grafik & tabel'
                  : 'Klik status untuk menyaring grafik'}
              </span>
            </div>
          </section>

          {/* Visualisasi Grafik Dinamis */}
          <section
            id="section-visual-grafik"
            aria-label="Grafik Tren dan Komposisi Berkas"
            className="grid grid-cols-1 xl:grid-cols-12 gap-6"
          >
            <div className="xl:col-span-7 bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-6 shadow-card flex flex-col justify-between min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <h3 className="text-[17px] font-bold text-slate-900 dark:text-slate-100">
                    Tren Berkas per Bulan (Tgl Posisi)
                  </h3>
                  {partsChip.length > 0 && (
                    <button
                      type="button"
                      id="chart-focus-chip"
                      onClick={onHapusFocusTren}
                      title="Klik untuk hapus filter aktif grafik"
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-smooth"
                    >
                      {`${partsChip.join(' • ')} ×`}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex rounded-lg bg-[#F7F9FC] dark:bg-[#162038] p-0.5 border border-slate-200/80 dark:border-slate-700/60 text-[11px]">
                    <button
                      type="button"
                      id="btn-tren-6b"
                      onClick={() => onUbahRentangTren('6B')}
                      className={
                        rentangGrafikTren === '6B'
                          ? 'px-2.5 py-1 rounded-md font-bold bg-white dark:bg-[#1E2B48] text-brand-blue dark:text-sky-300 shadow-2xs transition-smooth'
                          : 'px-2.5 py-1 rounded-md font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
                      }
                    >
                      6 Bulan
                    </button>
                    <button
                      type="button"
                      id="btn-tren-all"
                      onClick={() => onUbahRentangTren('ALL')}
                      className={
                        rentangGrafikTren === 'ALL'
                          ? 'px-2.5 py-1 rounded-md font-bold bg-white dark:bg-[#1E2B48] text-brand-blue dark:text-sky-300 shadow-2xs transition-smooth'
                          : 'px-2.5 py-1 rounded-md font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth'
                      }
                    >
                      Semua Bulan
                    </button>
                  </div>
                  <span
                    id="chart-period-label"
                    className="px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-slate-700/60 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
                  >
                    {periodLabel}
                  </span>
                </div>
              </div>

              <div className="relative w-full pt-1 select-none">
                <svg id="trend-chart-svg" viewBox="0 0 720 270" className="w-full h-auto overflow-visible">
                  {titik.length === 0 ? (
                    <text x="360" y="135" textAnchor="middle" className="text-sm fill-slate-400">
                      Tidak ada berkas dengan TGL POSISI valid pada filter ini
                    </text>
                  ) : (
                    <>
                      <defs>
                        <linearGradient id="areaGradSimon" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#257CFF" stopOpacity="0.20" />
                          <stop offset="85%" stopColor="#257CFF" stopOpacity="0.02" />
                          <stop offset="100%" stopColor="#257CFF" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>

                      <g className="text-[11px] fill-slate-400 font-medium tabular-nums">
                        {[0, 1, 2, 3, 4, 5].map((i) => {
                          const val = stepY * (5 - i);
                          const y = yTop + ((yBottom - yTop) * i) / 5;
                          return (
                            <React.Fragment key={i}>
                              <text x="38" y={y + 4} textAnchor="end">
                                {val.toLocaleString('id-ID')}
                              </text>
                              <line x1="48" y1={y} x2="705" y2={y} className="chart-grid-line" />
                            </React.Fragment>
                          );
                        })}
                      </g>

                      {bulanPosisiFilter &&
                        titikFokus &&
                        titik.some((t) => t.ym === bulanPosisiFilter) && (
                          <line
                            x1={titikFokus.x.toFixed(1)}
                            y1={yTop}
                            x2={titikFokus.x.toFixed(1)}
                            y2={yBottom}
                            stroke="#257CFF"
                            strokeWidth="1.8"
                            strokeDasharray="3 3"
                            opacity="0.55"
                          />
                        )}

                      {dArea && garisTotalTampil && (
                        <path
                          d={dArea}
                          fill="url(#areaGradSimon)"
                          className="transition-smooth pointer-events-none"
                        />
                      )}

                      <path
                        id="simon-selesai-line"
                        d={dSelesai}
                        fill="none"
                        stroke="#B030F8"
                        strokeWidth="2.2"
                        strokeDasharray="5 5"
                        strokeLinejoin="round"
                        style={{ opacity: garisSelesaiTampil ? '1' : '0.1' }}
                        className="transition-smooth pointer-events-none"
                      />
                      <path
                        id="simon-aktif-line"
                        d={dAktif}
                        fill="none"
                        stroke="#FB923C"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{ opacity: garisAktifTampil ? '1' : '0.1' }}
                        className="transition-smooth pointer-events-none"
                      />
                      <path
                        id="simon-total-line"
                        d={dMasuk}
                        fill="none"
                        stroke="#1967E5"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{ opacity: garisTotalTampil ? '1' : '0.1' }}
                        className="transition-smooth pointer-events-none"
                      />

                      <g className="pointer-events-none">
                        {titik.map((t) => (
                          <React.Fragment key={t.ym}>
                            {garisTotalTampil && (
                              <circle
                                cx={t.x.toFixed(1)}
                                cy={t.yTotal.toFixed(1)}
                                r={bulanPosisiFilter === t.ym ? '4.5' : '3'}
                                fill="#1967E5"
                                className="stroke-white dark:stroke-[#10172A]"
                                strokeWidth="1.5"
                              />
                            )}
                            {garisAktifTampil && (
                              <circle
                                cx={t.x.toFixed(1)}
                                cy={t.yAktif.toFixed(1)}
                                r={bulanPosisiFilter === t.ym ? '4' : '2.8'}
                                fill="#FB923C"
                                className="stroke-white dark:stroke-[#10172A]"
                                strokeWidth="1.3"
                              />
                            )}
                          </React.Fragment>
                        ))}
                      </g>

                      <g>
                        {titik.map((t) => (
                          <rect
                            key={t.ym}
                            onClick={() => onKlikBulanTren(t.ym)}
                            x={(t.x - hitWidth / 2).toFixed(1)}
                            y="10"
                            width={hitWidth.toFixed(1)}
                            height="248"
                            rx="6"
                            className="fill-transparent hover:fill-brand-blue/[0.04] cursor-pointer"
                          >
                            <title>{`${t.namaPanjang}: Total ${t.total}, Selesai/Tutup ${t.selesai}, Belum Selesai ${t.aktif}`}</title>
                          </rect>
                        ))}
                      </g>

                      {titikFokus && (
                        <g id="simon-chart-callout" className="transition-smooth pointer-events-none">
                          <circle
                            cx={titikFokus.x.toFixed(1)}
                            cy={yAnchor.toFixed(1)}
                            r="5"
                            fill="#FFFFFF"
                            stroke="#0F172A"
                            strokeWidth="2.5"
                          />
                          <g transform={`translate(${boxX.toFixed(1)}, ${boxY.toFixed(1)})`}>
                            <rect
                              x="0"
                              y="0"
                              width={boxW}
                              height={boxH}
                              rx="10"
                              fill="#0B0F23"
                              className="shadow-tooltip"
                            />
                            <text
                              id="callout-bulan"
                              x="12"
                              y="18"
                              fill="#94A3B8"
                              fontSize="10.5"
                              fontWeight="700"
                            >
                              {titikFokus.namaPanjang}
                            </text>
                            <circle cx="16" cy="33" r="3" fill="#257CFF" />
                            <text x="24" y="36.5" fill="#E2E8F0" fontSize="10.5" fontWeight="500">
                              Total:
                            </text>
                            <text
                              id="callout-masuk"
                              x="178"
                              y="36.5"
                              textAnchor="end"
                              fill="#FFFFFF"
                              fontSize="10.5"
                              fontWeight="700"
                            >
                              {`${titikFokus.total.toLocaleString('id-ID')} berkas`}
                            </text>
                            <circle cx="16" cy="49" r="3" fill="#B030F8" />
                            <text x="24" y="52.5" fill="#E2E8F0" fontSize="10.5" fontWeight="500">
                              Tuntas:
                            </text>
                            <text
                              id="callout-selesai"
                              x="178"
                              y="52.5"
                              textAnchor="end"
                              fill="#FFFFFF"
                              fontSize="10.5"
                              fontWeight="700"
                            >
                              {`${titikFokus.selesai.toLocaleString('id-ID')} berkas`}
                            </text>
                            <circle cx="16" cy="65" r="3" fill="#FB923C" />
                            <text x="24" y="68.5" fill="#E2E8F0" fontSize="10.5" fontWeight="500">
                              Belum Selesai:
                            </text>
                            <text
                              id="callout-aktif"
                              x="178"
                              y="68.5"
                              textAnchor="end"
                              fill="#FDBA74"
                              fontSize="10.5"
                              fontWeight="700"
                            >
                              {`${titikFokus.aktif.toLocaleString('id-ID')} berkas`}
                            </text>
                          </g>
                          <polygon points={triPts} fill="#0B0F23" />
                        </g>
                      )}

                      <g className="text-[11px] font-medium cursor-pointer" textAnchor="middle">
                        {titik.map((t) => {
                          const aktif = bulanPosisiFilter === t.ym;
                          return (
                            <text
                              key={t.ym}
                              onClick={() => onKlikBulanTren(t.ym)}
                              className={
                                aktif
                                  ? 'fill-brand-blue dark:fill-sky-400 font-extrabold'
                                  : 'fill-slate-500 dark:fill-slate-400 hover:fill-brand-blue dark:hover:fill-sky-300 hover:font-bold'
                              }
                              x={t.x.toFixed(1)}
                              y="252"
                            >
                              {t.label}
                            </text>
                          );
                        })}
                      </g>
                    </>
                  )}
                </svg>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 pl-2">
                <div className="flex flex-wrap items-center gap-3 sm:gap-5">
                  <button
                    type="button"
                    onClick={() => onToggleGarisTren('total')}
                    className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-white/5 transition-smooth"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-blue" />
                    <span
                      id="lbl-garis-total"
                      className={`text-[12px] font-medium text-slate-700 dark:text-slate-200 ${
                        garisTotalTampil ? '' : 'line-through opacity-50'
                      }`}
                    >
                      Total di Bulan
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleGarisTren('selesai')}
                    className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-white/5 transition-smooth"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-purple" />
                    <span
                      id="lbl-garis-selesai"
                      className={`text-[12px] font-medium text-slate-700 dark:text-slate-200 ${
                        garisSelesaiTampil ? '' : 'line-through opacity-50'
                      }`}
                    >
                      Selesai / Ditutup
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleGarisTren('aktif')}
                    className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-white/5 transition-smooth"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-orange" />
                    <span
                      id="lbl-garis-aktif"
                      className={`text-[12px] font-medium text-slate-700 dark:text-slate-200 ${
                        garisAktifTampil ? '' : 'line-through opacity-50'
                      }`}
                    >
                      Belum Selesai
                    </span>
                  </button>
                </div>
                <span id="chart-click-hint" className="text-[11px] text-slate-400 hidden sm:inline">
                  {clickHintText}
                </span>
              </div>
            </div>

            <div className="xl:col-span-5 bg-[#0D1126] text-white rounded-[20px] p-5 sm:p-6 shadow-card border border-white/[0.08] dark:border-slate-700/60 flex flex-col justify-between min-w-0">
              {/* Header: Judul + Pill Dropdown + Overflow Menu */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                    <h3 className="text-[18px] font-bold text-white tracking-tight">
                      Komposisi Status
                    </h3>
                    <div ref={dropdownRef} className="relative">
                      <button
                        type="button"
                        id="btn-ring-mode-dropdown"
                        onClick={() => {
                          setDropdownOpen((prev) => !prev);
                          setMenuOpen(false);
                        }}
                        aria-haspopup="menu"
                        aria-expanded={dropdownOpen}
                        className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.1] text-[12px] font-semibold text-slate-200 flex items-center gap-1.5 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                      >
                        <span>{modeRing === 'UTAMA' ? 'Utama' : 'Lainnya'}</span>
                        <svg
                          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                            dropdownOpen ? 'rotate-180' : ''
                          }`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2.2"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>

                      {dropdownOpen && (
                        <div
                          role="menu"
                          aria-label="Pilih kelompok status"
                          className="absolute left-0 top-full mt-1.5 w-52 rounded-xl bg-[#161B36] border border-white/10 shadow-tooltip py-1.5 z-20"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setModeRing('UTAMA');
                              setDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-[12px] flex items-center justify-between gap-2 transition-smooth ${
                              modeRing === 'UTAMA'
                                ? 'bg-white/[0.1] text-white font-bold'
                                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white font-medium'
                            }`}
                          >
                            <span>Status Utama</span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {`${totalUtama.toLocaleString('id-ID')} berkas`}
                            </span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setModeRing('LAINNYA');
                              setDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-[12px] flex items-center justify-between gap-2 transition-smooth ${
                              modeRing === 'LAINNYA'
                                ? 'bg-white/[0.1] text-white font-bold'
                                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white font-medium'
                            }`}
                          >
                            <span>Status Lainnya</span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {`${totalLainnya.toLocaleString('id-ID')} berkas`}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div ref={menuRef} className="relative shrink-0">
                    <button
                      type="button"
                      id="btn-ring-more-menu"
                      aria-label="Opsi grafik komposisi"
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => {
                        setMenuOpen((prev) => !prev);
                        setDropdownOpen(false);
                      }}
                      className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                    >
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                        <circle cx="5" cy="12" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="19" cy="12" r="1.8" />
                      </svg>
                    </button>

                    {menuOpen && (
                      <div
                        role="menu"
                        aria-label="Menu opsi grafik komposisi"
                        className="absolute right-0 top-full mt-1.5 w-52 rounded-xl bg-[#161B36] border border-white/10 shadow-tooltip py-1.5 z-20"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setModeRing((prev) => (prev === 'UTAMA' ? 'LAINNYA' : 'UTAMA'));
                            setMenuOpen(false);
                          }}
                          className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-200 hover:bg-white/[0.07] hover:text-white transition-smooth"
                        >
                          {modeRing === 'UTAMA' ? 'Lihat Status Lainnya' : 'Lihat Status Utama'}
                        </button>
                        {irisanDonatAktif && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onPilihIrisanDonat(irisanDonatAktif);
                              setMenuOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left text-[12px] font-medium text-amber-300 hover:bg-white/[0.07] transition-smooth"
                          >
                            Lepas filter aktif
                          </button>
                        )}
                        <div className="my-1 border-t border-white/[0.08]" />
                        <div className="px-3 py-1.5 text-[11px] font-medium text-slate-400 tabular-nums">
                          {`Total ${stats.total.toLocaleString('id-ID')} berkas`}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-[12.5px] leading-relaxed text-slate-400 mt-2">
                  {ringSubtitle}
                </p>
              </div>

              {/* Body Tengah: Metrik Kiri + Concentric Activity Rings Kanan */}
              <div className="flex flex-col min-[420px]:flex-row items-center justify-between gap-3 2xl:gap-4 my-4">
                <div
                  id="donut-legend-grid"
                  className="flex flex-col gap-2 w-full min-[420px]:w-auto flex-1 min-w-0"
                >
                  {activeRings.map((ring) => {
                    const aktif = irisanDonatAktif === ring.kode;
                    const hovered = hoveredInView === ring.kode;
                    const dimmed = Boolean(focusKode && focusKode !== ring.kode);
                    return (
                      <button
                        key={ring.kode}
                        type="button"
                        onClick={() => onPilihIrisanDonat(ring.kode)}
                        onMouseEnter={() => setHoveredRing(ring.kode)}
                        onMouseLeave={() =>
                          setHoveredRing((prev) => (prev === ring.kode ? null : prev))
                        }
                        aria-pressed={aktif}
                        className={`group text-left rounded-xl px-2.5 py-2 -mx-2.5 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
                          aktif
                            ? 'bg-white/[0.08] ring-1 ring-white/15'
                            : hovered
                            ? 'bg-white/[0.05]'
                            : 'hover:bg-white/[0.04]'
                        } ${dimmed ? 'opacity-55' : ''}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[12px] font-medium text-slate-300 truncate">
                            {ring.label}
                          </span>
                          <span className="text-[10.5px] font-semibold text-slate-400 tabular-nums shrink-0">
                            {formatPersen(ring.jumlah, stats.total)}
                          </span>
                          {aktif && (
                            <span className="px-1.5 py-0.5 rounded bg-white/15 text-[9.5px] font-bold text-white uppercase tracking-wide shrink-0">
                              Aktif
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums flex-wrap">
                          <span
                            className="text-[23px] 2xl:text-[26px] leading-none font-extrabold tracking-tight"
                            style={{ color: ring.textColor }}
                          >
                            {ring.jumlah.toLocaleString('id-ID')}
                          </span>
                          <span
                            className="text-[11.5px] 2xl:text-[12px] font-semibold"
                            style={{ color: ring.denomColor }}
                          >
                            {`/ ${ringDenominator.toLocaleString('id-ID')} ${ringDenomSuffix}`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="relative flex items-center justify-center shrink-0 select-none">
                  <svg
                    id="donut-chart-svg"
                    viewBox="0 0 220 220"
                    aria-label="Grafik cincin komposisi status berkas"
                    className="w-[164px] h-[164px] 2xl:w-[188px] 2xl:h-[188px] overflow-visible"
                  >
                    <defs>
                      {activeRings.map((ring) => (
                        <linearGradient
                          key={ring.gradId}
                          id={ring.gradId}
                          gradientUnits="userSpaceOnUse"
                          x1="200"
                          y1="160"
                          x2="30"
                          y2="50"
                        >
                          <stop offset="0%" stopColor={ring.gradStops[0]} />
                          <stop offset="55%" stopColor={ring.gradStops[1]} />
                          <stop offset="100%" stopColor={ring.gradStops[2]} />
                        </linearGradient>
                      ))}
                      <filter id="ringBadgeShadow" x="-40%" y="-40%" width="180%" height="180%">
                        <feDropShadow
                          dx="0"
                          dy="1"
                          stdDeviation="1.5"
                          floodColor="#050814"
                          floodOpacity="0.65"
                        />
                      </filter>
                      <filter id="ringActiveGlow" x="-25%" y="-25%" width="150%" height="150%">
                        <feDropShadow
                          dx="0"
                          dy="0"
                          stdDeviation="3.5"
                          floodColor="#FFFFFF"
                          floodOpacity="0.28"
                        />
                      </filter>
                    </defs>

                    {/* Layer 1: Background ring tracks */}
                    {activeRings.map((ring) => {
                      const isDimmed = Boolean(focusKode && focusKode !== ring.kode);
                      return (
                        <circle
                          key={`track-${ring.kode}`}
                          cx="110"
                          cy="110"
                          r={ring.r}
                          fill="none"
                          stroke={ring.trackColor}
                          strokeWidth={ring.strokeWidth}
                          style={{ opacity: isDimmed ? 0.55 : 1 }}
                          className="activity-ring-track"
                          onClick={() => onPilihIrisanDonat(ring.kode)}
                          onMouseEnter={() => setHoveredRing(ring.kode)}
                          onMouseLeave={() =>
                            setHoveredRing((prev) => (prev === ring.kode ? null : prev))
                          }
                        />
                      );
                    })}

                    {/* Layer 2: Progress arcs clockwise from 12 o'clock */}
                    <g transform="rotate(-90 110 110)">
                      {activeRings.map((ring) => {
                        const circumference = 2 * Math.PI * ring.r;
                        const ratio =
                          ringDenominator > 0 ? Math.min(1, ring.jumlah / ringDenominator) : 0;
                        const arcLen =
                          ring.jumlah > 0 && ringDenominator > 0
                            ? ratio >= 0.999
                              ? circumference
                              : Math.max(ratio * circumference, 4)
                            : 0;
                        const aktif = irisanDonatAktif === ring.kode;
                        const isFocused = focusKode === ring.kode;
                        const isDimmed = Boolean(focusKode && focusKode !== ring.kode);

                        return (
                          <circle
                            key={ring.kode}
                            id={`donut-seg-${ring.kode}`}
                            role="button"
                            tabIndex={0}
                            aria-label={`${ring.label}: ${ring.jumlah.toLocaleString('id-ID')} berkas (${formatPersen(ring.jumlah, stats.total)})`}
                            aria-pressed={aktif}
                            onClick={() => onPilihIrisanDonat(ring.kode)}
                            onMouseEnter={() => setHoveredRing(ring.kode)}
                            onMouseLeave={() =>
                              setHoveredRing((prev) => (prev === ring.kode ? null : prev))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onPilihIrisanDonat(ring.kode);
                              }
                            }}
                            cx="110"
                            cy="110"
                            r={ring.r}
                            fill="none"
                            stroke={`url(#${ring.gradId})`}
                            strokeWidth={ring.strokeWidth}
                            strokeLinecap={arcLen > 0 ? 'round' : 'butt'}
                            strokeDasharray={`${arcLen.toFixed(2)} ${circumference.toFixed(2)}`}
                            strokeOpacity={arcLen > 0 ? 1 : 0}
                            filter={isFocused && arcLen > 0 ? 'url(#ringActiveGlow)' : undefined}
                            style={{ opacity: isDimmed ? 0.35 : 1 }}
                            className="activity-ring-arc"
                          >
                            <title>{`${ring.label}: ${ring.jumlah.toLocaleString('id-ID')} berkas (${formatPersen(ring.jumlah, stats.total)})`}</title>
                          </circle>
                        );
                      })}
                    </g>

                    {/* Layer 3: Unrotated 12 o'clock icon badges */}
                    <g className="pointer-events-none">
                      {activeRings.map((ring) => {
                        const isDimmed = Boolean(focusKode && focusKode !== ring.kode);
                        const badgeOpacity = isDimmed ? 0.45 : ring.jumlah === 0 ? 0.55 : 1;
                        return (
                          <g
                            key={`badge-${ring.kode}`}
                            transform={`translate(110, ${ring.badgeY})`}
                            style={{ opacity: badgeOpacity, transition: 'opacity 0.22s ease' }}
                          >
                            <circle
                              r="8.2"
                              fill={ring.badgeColor}
                              filter="url(#ringBadgeShadow)"
                            />
                            {renderRingBadgeIcon(ring.icon, ring.iconColor)}
                          </g>
                        );
                      })}
                    </g>

                    {/* Layer 4: Center percentage readout on hover/active */}
                    {focusedRingInView && (
                      <g className="pointer-events-none">
                        <text
                          x="110"
                          y="115"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="15"
                          fontWeight="800"
                          className="tabular-nums"
                        >
                          {formatPersen(focusedRingInView.jumlah, stats.total)}
                        </text>
                      </g>
                    )}
                  </svg>
                </div>
              </div>

              {/* Footer: Total Berkas & Tuntas dengan Mini Visual Tren */}
              <div className="border-t border-white/[0.08] pt-4 mt-1 grid grid-cols-2 gap-4">
                <div className="relative overflow-hidden rounded-lg py-0.5 pr-1">
                  {miniSeri.length > 0 && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 110 38"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute right-0 bottom-0 w-24 sm:w-28 h-9 opacity-30"
                    >
                      {miniSeri.map((m, idx) => {
                        const barH = Math.max(3, (m.total / maxMiniTotal) * 34);
                        const x = 110 - (miniSeri.length - idx) * 7.5;
                        return (
                          <rect
                            key={m.ym}
                            x={x.toFixed(1)}
                            y={(38 - barH).toFixed(1)}
                            width="4.5"
                            height={barH.toFixed(1)}
                            rx="1"
                            fill="#64748B"
                          />
                        );
                      })}
                    </svg>
                  )}
                  <div className="relative z-10">
                    <p className="text-[11.5px] font-medium text-slate-400">Total Berkas</p>
                    <div className="flex items-baseline gap-1.5 mt-1 tabular-nums flex-wrap">
                      <span className="text-[22px] sm:text-[24px] font-extrabold text-white tracking-tight leading-none">
                        {stats.total.toLocaleString('id-ID')}
                      </span>
                      <span className="text-[12px] font-medium text-slate-400">berkas</span>
                    </div>
                  </div>
                </div>

                <div className="relative overflow-hidden rounded-lg py-0.5 pr-1">
                  {lastSparkPt && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 110 38"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute right-0 bottom-0 w-24 sm:w-28 h-9 opacity-45"
                    >
                      <defs>
                        <linearGradient id="footerSparkGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.28" />
                          <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      <path d={sparkAreaD} fill="url(#footerSparkGrad)" />
                      <path
                        d={sparkLineD}
                        fill="none"
                        stroke="#64748B"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx={lastSparkPt.x.toFixed(1)}
                        cy={lastSparkPt.y.toFixed(1)}
                        r="2.3"
                        fill="#0D1126"
                        stroke="#94A3B8"
                        strokeWidth="1.4"
                      />
                    </svg>
                  )}
                  <div className="relative z-10">
                    <p className="text-[11.5px] font-medium text-slate-400">Tuntas</p>
                    <div className="flex items-baseline gap-1.5 mt-1 tabular-nums flex-wrap">
                      <span className="text-[22px] sm:text-[24px] font-extrabold text-white tracking-tight leading-none">
                        {formatPersen(selesaiGroupCount, stats.total)}
                      </span>
                      <span className="text-[12px] font-medium text-slate-400">selesai</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
