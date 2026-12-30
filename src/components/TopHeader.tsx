'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import SimonLogoMark from '@/components/SimonLogoMark';
import { useTheme } from '@/components/ThemeProvider';
import ThemeToggleButton from '@/components/ThemeToggleButton';
import {
  LiquidNavbar,
  NimbusIcons,
  type LiquidNavItem,
} from '@/components/ui/liquid-glass-navbar';
import { hitungRingkasanTemuanSync } from '@/lib/sync-summary';
import type {
  HalamanAktif,
  LaporanTemuanSync,
  Peran,
  StatistikData,
} from '@/types/simon';

interface TopHeaderProps {
  peran: Peran;
  halamanAktif: HalamanAktif;
  stats: StatistikData;
  anomaliOpen: boolean;
  laporanSync?: LaporanTemuanSync | null;
  onOpenMobileSidebar: () => void;
  onPindahHalaman: (halaman: HalamanAktif) => void;
  onKembaliKeUtama: () => void;
  onToggleAnomali: () => void;
  onSelectKondisiAnomali: (kode: string) => void;
  onBukaTinjauSync?: () => void;
  onTandaiSyncDitinjau?: () => void;
  onTambahBerkas: () => void;
  onBukaLoginAdmin: () => void;
  onKeluarSesi: () => void;
}

const ADMIN_VISUAL_DROPDOWN_ITEMS: {
  id: HalamanAktif;
  label: string;
  shortLabel: string;
  desc: string;
  icon: 'trend' | 'map';
}[] = [
  {
    id: 'grafik',
    label: 'Grafik & Tren',
    shortLabel: 'Grafik',
    desc: 'Tren berkas bulanan & komposisi status',
    icon: 'trend',
  },
  {
    id: 'peta',
    label: 'Peta Spasial Desa',
    shortLabel: 'Peta',
    desc: 'Sebaran berkas 306 desa & citra satelit',
    icon: 'map',
  },
];

const ADMIN_DROPDOWN_ITEMS: {
  id: HalamanAktif;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    id: 'spk',
    label: 'Input SPK (Data Ukur)',
    shortLabel: 'Input SPK',
    desc: 'Input berkas SPK dari DATA UKUR ke OPNAME',
  },
  {
    id: 'unggah',
    label: 'Impor Excel / Sheets',
    shortLabel: 'Impor Data',
    desc: 'Impor file Excel atau tarik dari Google Sheets',
  },
  {
    id: 'riwayat',
    label: 'Riwayat Versi',
    shortLabel: 'Riwayat',
    desc: 'Cadangan & pemulihan versi data',
  },
  {
    id: 'perubahan',
    label: 'History Perubahan',
    shortLabel: 'Perubahan',
    desc: 'Log harian tambah, ubah & hapus (7 hari)',
  },
  {
    id: 'atur',
    label: 'Atur Status & Nama',
    shortLabel: 'Status & Nama',
    desc: 'Pemetaan status & alias petugas',
  },
  {
    id: 'kolom',
    label: 'Tampilan Kolom',
    shortLabel: 'Kolom',
    desc: 'Visibilitas kolom & rincian user',
  },
];

export default function TopHeader({
  peran,
  halamanAktif,
  stats,
  anomaliOpen,
  laporanSync = null,
  onOpenMobileSidebar,
  onPindahHalaman,
  onKembaliKeUtama,
  onToggleAnomali,
  onSelectKondisiAnomali,
  onBukaTinjauSync,
  onTandaiSyncDitinjau,
  onTambahBerkas,
  onBukaLoginAdmin,
  onKeluarSesi,
}: TopHeaderProps) {
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [visualMenuOpen, setVisualMenuOpen] = useState(false);
  const [visualMenuLeft, setVisualMenuLeft] = useState<number>(0);
  const [prevHalaman, setPrevHalaman] = useState<HalamanAktif>(halamanAktif);
  const [prevAnomaliOpen, setPrevAnomaliOpen] = useState<boolean>(anomaliOpen);
  const [pendingNav, setPendingNav] = useState<{
    from: HalamanAktif;
    to: HalamanAktif;
  } | null>(null);
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const navTimerRef = useRef<number | null>(null);
  const pendingClearTimerRef = useRef<number | null>(null);
  const { isDark } = useTheme();

  // Bersihkan pendingNav & tutup menu dropdown setiap kali rute aktif benar-benar berubah,
  // agar navigasi dari luar navbar (popover anomali, tinjau sync, pencarian, tombol Back)
  // tidak pernah tertarik kembali ke pendingNav lama.
  if (prevHalaman !== halamanAktif) {
    setPrevHalaman(halamanAktif);
    if (pendingNav !== null) {
      setPendingNav(null);
    }
    if (adminMenuOpen) {
      setAdminMenuOpen(false);
    }
    if (visualMenuOpen) {
      setVisualMenuOpen(false);
    }
  }

  if (prevAnomaliOpen !== anomaliOpen) {
    setPrevAnomaliOpen(anomaliOpen);
    if (anomaliOpen) {
      if (adminMenuOpen) setAdminMenuOpen(false);
      if (visualMenuOpen) setVisualMenuOpen(false);
    }
  }

  const effectiveHalaman =
    pendingNav && pendingNav.from === halamanAktif ? pendingNav.to : halamanAktif;

  const totalAnomali = stats.ganda + stats.janggal + stats.tidakDiUnggahan;
  const ringkasanSync = hitungRingkasanTemuanSync(laporanSync);
  const jumlahTemuanSync = ringkasanSync.total;
  const adaNotifSyncBaru =
    peran === 'ADMIN' && Boolean(laporanSync && !laporanSync.sudahDitinjau && jumlahTemuanSync > 0);
  const anomaliItems = [
    {
      kode: 'BERKAS_GANDA',
      judul: `${stats.ganda.toLocaleString('id-ID')} berkas ganda dirapikan`,
      sub: 'Diambil dari tanggal posisi terbaru / baris terbawah',
    },
    {
      kode: 'DATA_JANGGAL',
      judul: `${stats.janggal.toLocaleString('id-ID')} berkas tahun / tanggal janggal`,
      sub: 'Tetap ditampilkan dengan penanda khusus',
    },
    {
      kode: 'TIDAK_DI_UNGGAHAN',
      judul: `${stats.tidakDiUnggahan.toLocaleString('id-ID')} berkas tidak ada di unggahan terakhir`,
      sub: 'Dipertahankan agar riwayat berkas tidak hilang',
    },
  ];

  const adalahAdmin = peran === 'ADMIN';
  const activeDropdownItem = ADMIN_DROPDOWN_ITEMS.find((item) => item.id === effectiveHalaman);
  const activeVisualItem = ADMIN_VISUAL_DROPDOWN_ITEMS.find(
    (item) => item.id === effectiveHalaman
  );

  const liquidNavItems = useMemo<LiquidNavItem[]>(() => {
    const base: LiquidNavItem[] = [
      {
        id: 'top-nav-beranda',
        label: 'Beranda',
        icon: NimbusIcons.home,
        fx: 'glow',
      },
      {
        id: 'top-nav-pantau',
        label: 'Pantau Berkas',
        shortLabel: adalahAdmin ? 'Pantau' : undefined,
        title: 'Pantau Berkas',
        icon: NimbusIcons.folderSearch,
        fx: 'drop',
      },
      {
        id: 'top-nav-rekap',
        label: 'Rekap & Tunggakan',
        shortLabel: 'Rekap',
        title: 'Rekap & Tunggakan',
        icon: NimbusIcons.rekap,
        fx: 'wave',
      },
      ...(!adalahAdmin
        ? [
            {
              id: 'top-nav-peta',
              label: 'Peta Desa',
              icon: NimbusIcons.map,
              fx: 'pop' as const,
            },
            {
              id: 'top-nav-grafik',
              label: 'Grafik & Tren',
              title: 'Grafik & Tren',
              icon: NimbusIcons.trend,
              fx: 'spin' as const,
            },
          ]
        : [
            {
              id: 'top-nav-visual-menu',
              label:
                activeVisualItem?.id === 'peta'
                  ? 'Peta Desa'
                  : activeVisualItem?.id === 'grafik'
                  ? 'Grafik & Tren'
                  : 'Grafik & Peta',
              shortLabel: activeVisualItem ? activeVisualItem.shortLabel : 'Grafik',
              title: activeVisualItem
                ? activeVisualItem.label
                : 'Grafik & Tren / Peta Spasial Desa',
              icon: activeVisualItem?.id === 'peta' ? NimbusIcons.map : NimbusIcons.trend,
              fx: activeVisualItem?.id === 'peta' ? ('pop' as const) : ('spin' as const),
              allowReselect: true,
              ariaExpanded: visualMenuOpen,
              ariaHasPopup: 'menu' as const,
              trailing: (
                <svg
                  className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
                    visualMenuOpen ? 'rotate-180' : ''
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              ),
            },
          ]),
    ];

    if (!adalahAdmin) return base;

    return [
      ...base,
      {
        id: 'top-nav-kelola',
        label: 'Kelola Berkas',
        shortLabel: 'Kelola',
        title: 'Kelola Berkas',
        icon: NimbusIcons.manage,
        fx: 'pop',
      },
      {
        id: 'top-nav-admin-menu',
        label: activeDropdownItem ? activeDropdownItem.shortLabel : 'Menu Admin',
        title: activeDropdownItem ? activeDropdownItem.label : 'Menu Admin',
        icon: NimbusIcons.sliders,
        fx: 'spin',
        allowReselect: true,
        ariaExpanded: adminMenuOpen,
        ariaHasPopup: 'menu',
        trailing: (
          <svg
            className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
              adminMenuOpen ? 'rotate-180' : ''
            }`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        ),
      },
    ];
  }, [adalahAdmin, activeDropdownItem, activeVisualItem, adminMenuOpen, visualMenuOpen]);

  const activeLiquidIndex = useMemo(() => {
    if (adalahAdmin) {
      if (adminMenuOpen) return 5;
      if (visualMenuOpen) return 3;
      if (effectiveHalaman === 'beranda') return 0;
      if (effectiveHalaman === 'pantau') return 1;
      if (effectiveHalaman === 'rekap') return 2;
      if (effectiveHalaman === 'grafik' || effectiveHalaman === 'peta') return 3;
      if (effectiveHalaman === 'kelola') return 4;
      if (activeDropdownItem) return 5;
      return 0;
    }
    if (effectiveHalaman === 'beranda') return 0;
    if (effectiveHalaman === 'pantau') return 1;
    if (effectiveHalaman === 'rekap') return 2;
    if (effectiveHalaman === 'peta') return 3;
    if (effectiveHalaman === 'grafik') return 4;
    return 0;
  }, [adalahAdmin, adminMenuOpen, visualMenuOpen, effectiveHalaman, activeDropdownItem]);

  const cancelPendingNav = () => {
    if (navTimerRef.current !== null) {
      window.clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
    if (pendingClearTimerRef.current !== null) {
      window.clearTimeout(pendingClearTimerRef.current);
      pendingClearTimerRef.current = null;
    }
    setPendingNav(null);
  };

  const navigateFromDropdown = (target: HalamanAktif) => {
    setAdminMenuOpen(false);
    setVisualMenuOpen(false);
    cancelPendingNav();
    if (target === halamanAktif) return;
    setPendingNav({ from: halamanAktif, to: target });
    onPindahHalaman(target);
    pendingClearTimerRef.current = window.setTimeout(() => {
      pendingClearTimerRef.current = null;
      setPendingNav(null);
    }, 1500);
  };

  const navigateWithLiquidLead = (target: HalamanAktif, onNavigate?: () => void) => {
    setAdminMenuOpen(false);
    setVisualMenuOpen(false);
    if (navTimerRef.current !== null) {
      window.clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
    if (pendingClearTimerRef.current !== null) {
      window.clearTimeout(pendingClearTimerRef.current);
      pendingClearTimerRef.current = null;
    }
    if (target === halamanAktif) {
      setPendingNav(null);
      return;
    }
    const trigger = onNavigate ?? (() => onPindahHalaman(target));
    const reducedMotion = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
    if (reducedMotion) {
      setPendingNav(null);
      trigger();
      return;
    }
    setPendingNav({ from: halamanAktif, to: target });
    // Biarkan tetesan air meluncur mulus melintasi pil (~180ms) sebelum DOM halaman baru di-mount
    navTimerRef.current = window.setTimeout(() => {
      navTimerRef.current = null;
      trigger();
      // Pengaman jika navigasi dibatalkan/tertahan (mis. dialihkan ke modal login)
      pendingClearTimerRef.current = window.setTimeout(() => {
        pendingClearTimerRef.current = null;
        setPendingNav(null);
      }, 1500);
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
      if (pendingClearTimerRef.current !== null) {
        window.clearTimeout(pendingClearTimerRef.current);
      }
    };
  }, []);

  const handleLiquidNavChange = (index: number) => {
    if (index === 0) {
      navigateWithLiquidLead('beranda');
      return;
    }
    if (index === 1) {
      navigateWithLiquidLead('pantau');
      return;
    }
    if (index === 2) {
      navigateWithLiquidLead('rekap');
      return;
    }
    if (adalahAdmin) {
      if (index === 3) {
        if (!visualMenuOpen) {
          if (anomaliOpen) onToggleAnomali();
          setAdminMenuOpen(false);
          const triggerEl = document.getElementById('top-nav-visual-menu');
          const wrapEl = adminMenuRef.current;
          if (triggerEl && wrapEl) {
            const tr = triggerEl.getBoundingClientRect();
            const wr = wrapEl.getBoundingClientRect();
            const popoverW = 264;
            const centeredLeft = tr.left - wr.left + tr.width / 2 - popoverW / 2;
            const maxLeft = Math.max(0, wr.width - popoverW);
            setVisualMenuLeft(Math.max(0, Math.min(centeredLeft, maxLeft)));
          }
        }
        setVisualMenuOpen((prev) => !prev);
        return;
      }
      if (index === 4) {
        navigateWithLiquidLead('kelola');
        return;
      }
      if (index === 5) {
        if (!adminMenuOpen) {
          if (anomaliOpen) onToggleAnomali();
          setVisualMenuOpen(false);
        }
        setAdminMenuOpen((prev) => !prev);
      }
      return;
    }
    if (index === 3) {
      navigateWithLiquidLead('peta');
      return;
    }
    if (index === 4) {
      navigateWithLiquidLead('grafik');
    }
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target as Node)) {
        setAdminMenuOpen(false);
        setVisualMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAdminMenuOpen(false);
        setVisualMenuOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <header className="sticky top-0 z-[35] bg-white/85 dark:bg-[#0B1121]/85 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/80 transition-colors">
      <div className="w-full px-2.5 sm:px-5 xl:px-5 2xl:px-6 min-h-[64px] sm:min-h-[70px] py-2 flex items-center justify-between gap-1.5 sm:gap-2.5 xl:gap-3">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 xl:flex-initial xl:shrink-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="xl:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F4F7FB] dark:bg-[#131B31] hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent dark:border-slate-700/60 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 transition-smooth"
            aria-label="Buka Menu Navigasi"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => navigateWithLiquidLead('beranda', onKembaliKeUtama)}
            title="Kembali ke Halaman Utama SIMON SPP"
            className="flex items-center gap-2 sm:gap-2.5 text-left group min-w-0 max-w-full xl:shrink-0"
          >
            <div className="hidden min-[430px]:flex w-8 h-8 xl:w-9 xl:h-9 rounded-xl bg-navy-950 dark:bg-[#16213B] dark:border dark:border-slate-700/70 items-center justify-center shadow-xs group-hover:scale-105 transition-transform shrink-0">
              <SimonLogoMark variant="dark-bg" className="w-4 h-4 xl:w-5 xl:h-5" />
            </div>
            <div className="min-w-0 overflow-hidden sm:overflow-visible sm:shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="block font-display font-extrabold text-[11px] min-[400px]:text-[12.5px] sm:text-[14px] xl:text-[14.5px] 2xl:text-[15px] tracking-[0.02em] min-[400px]:tracking-[0.04em] sm:tracking-[0.08em] xl:tracking-[0.1em] text-slate-900 dark:text-white leading-tight truncate sm:whitespace-nowrap">
                  SIMON SPP
                </span>
                {adalahAdmin && (
                  <>
                    <span
                      className="sm:hidden inline-block w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-100 dark:ring-emerald-900/60 shrink-0"
                      title="Mode Admin"
                      aria-label="Mode Admin"
                    />
                    <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 text-[9.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Admin
                    </span>
                  </>
                )}
              </div>
              <span className="hidden sm:block text-[9px] xl:text-[9.5px] font-bold uppercase tracking-[0.09em] xl:tracking-[0.11em] text-[#D99100] dark:text-amber-400 mt-0.5 truncate">
                ATR/BPN Kab. Jombang
              </span>
            </div>
          </button>
        </div>

        <div className="hidden xl:flex items-center relative shrink-0" ref={adminMenuRef}>
          <LiquidNavbar
            id="landing-top-nav"
            ariaLabel="Navigasi Portal SIMON SPP"
            items={liquidNavItems}
            active={activeLiquidIndex}
            onChange={handleLiquidNavChange}
            tone={isDark ? 'dark' : 'light'}
            compact={false}
            sound={false}
          />

          {adalahAdmin && visualMenuOpen && (
            <div
              id="admin-visual-popover"
              role="menu"
              style={{ left: `${visualMenuLeft}px` }}
              className="absolute top-[calc(100%+10px)] w-[264px] bg-white/95 dark:bg-[#131C33]/95 backdrop-blur-xl rounded-2xl shadow-xl border border-slate-100 dark:border-slate-700/70 p-2 z-50"
            >
              <div className="px-2.5 py-1.5 mb-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Visualisasi &amp; Spasial
                </span>
              </div>
              <div className="space-y-0.5">
                {ADMIN_VISUAL_DROPDOWN_ITEMS.map((item) => {
                  const aktif = halamanAktif === item.id;
                  return (
                    <button
                      key={item.id}
                      id={`top-nav-visual-${item.id}`}
                      type="button"
                      role="menuitem"
                      onClick={() => navigateFromDropdown(item.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl flex items-start gap-2.5 transition-smooth ${
                        aktif
                          ? 'bg-blue-50/80 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <span
                        className={`mt-0.5 shrink-0 ${
                          aktif
                            ? 'text-brand-blue dark:text-sky-300'
                            : 'text-slate-400 dark:text-slate-400'
                        }`}
                      >
                        {item.icon === 'map' ? NimbusIcons.map : NimbusIcons.trend}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-semibold leading-snug">
                          {item.label}
                        </span>
                        <span
                          className={`block text-[11px] mt-0.5 leading-snug ${
                            aktif ? 'text-brand-blue/75 dark:text-sky-300/80' : 'text-slate-400'
                          }`}
                        >
                          {item.desc}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {adalahAdmin && adminMenuOpen && (
            <div
              id="admin-nav-popover"
              role="menu"
              className="absolute right-0 top-[calc(100%+10px)] w-64 bg-white/95 dark:bg-[#131C33]/95 backdrop-blur-xl rounded-2xl shadow-xl border border-slate-100 dark:border-slate-700/70 p-2 z-50"
            >
              <div className="px-2.5 py-1.5 mb-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Pengaturan &amp; Data Admin
                </span>
              </div>
              <div className="space-y-0.5">
                {ADMIN_DROPDOWN_ITEMS.map((item) => {
                  const aktif = halamanAktif === item.id;
                  return (
                    <button
                      key={item.id}
                      id={`top-nav-admin-${item.id}`}
                      type="button"
                      role="menuitem"
                      onClick={() => navigateFromDropdown(item.id)}
                      className={`w-full text-left px-3 py-2 rounded-xl transition-smooth ${
                        aktif
                          ? 'bg-blue-50/80 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <p className="text-[12.5px] font-semibold leading-snug">{item.label}</p>
                      <p
                        className={`text-[11px] mt-0.5 leading-snug ${
                          aktif ? 'text-brand-blue/75 dark:text-sky-300/80' : 'text-slate-400'
                        }`}
                      >
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div id="top-right-actions" className="flex items-center gap-1 sm:gap-1.5 xl:gap-2 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setAdminMenuOpen(false);
                setVisualMenuOpen(false);
                onToggleAnomali();
              }}
              title="Ringkasan Kondisi Data Aktif"
              aria-label="Pemeriksaan Kondisi Data"
              className="relative h-9 2xl:h-10 px-2 xl:px-2.5 2xl:px-3 rounded-xl bg-[#F4F7FB] dark:bg-[#131B31] hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 sm:gap-1.5 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-smooth border border-slate-200/70 dark:border-slate-700/60 whitespace-nowrap"
            >
              <svg
                className="w-4 h-4 text-amber-500 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                />
              </svg>
              <span className={adalahAdmin ? 'hidden' : 'hidden 2xl:inline'}>Catatan Data</span>
              <span
                id="anomali-badge-count"
                className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10.5px] font-bold tabular-nums"
              >
                {totalAnomali.toLocaleString('id-ID')}
              </span>
              {adaNotifSyncBaru && (
                <span
                  aria-label="Ada temuan sinkronisasi perlu ditinjau"
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#0B1121]"
                />
              )}
            </button>

            {anomaliOpen && (
              <div
                id="anomali-popover"
                className="fixed inset-x-3 top-[72px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-[50px] sm:w-80 bg-white dark:bg-[#131C33] rounded-2xl shadow-xl border border-slate-100 dark:border-slate-700/70 p-4 z-50"
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Ringkasan Kondisi Data Aktif
                  </span>
                  <span className="text-[10.5px] text-slate-400">Klik untuk saring</span>
                </div>
                <div
                  id="anomali-popover-list"
                  className="divide-y divide-slate-100 dark:divide-slate-800 text-xs mt-1"
                >
                  {anomaliItems.map((it) => (
                    <button
                      key={it.kode}
                      type="button"
                      onClick={() => {
                        cancelPendingNav();
                        onSelectKondisiAnomali(it.kode);
                      }}
                      className="w-full py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg px-2 transition-smooth"
                    >
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{it.judul}</p>
                      <p className="text-slate-400 text-[11px] mt-0.5">{it.sub}</p>
                    </button>
                  ))}
                </div>
                {adalahAdmin && laporanSync && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Tinjau Sinkronisasi Terakhir
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          laporanSync.sudahDitinjau || jumlahTemuanSync === 0
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {jumlahTemuanSync === 0
                          ? 'Bersih'
                          : laporanSync.sudahDitinjau
                          ? 'Sudah Dicek'
                          : `${jumlahTemuanSync.toLocaleString('id-ID')} Temuan`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {`${laporanSync.waktuTeks} • ${ringkasanSync.duplikat.toLocaleString(
                        'id-ID'
                      )} ganda, ${ringkasanSync.janggal.toLocaleString('id-ID')} tahun/tgl janggal`}
                    </p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          cancelPendingNav();
                          onBukaTinjauSync?.();
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-brand-blue hover:bg-brand-blueDark text-white text-[11px] font-semibold transition-smooth"
                      >
                        Tinjau Masalah Saja
                      </button>
                      {!laporanSync.sudahDitinjau && jumlahTemuanSync > 0 && (
                        <button
                          type="button"
                          onClick={() => onTandaiSyncDitinjau?.()}
                          className="px-2.5 py-1.5 rounded-lg bg-[#F4F7FB] dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-smooth"
                        >
                          Sudah Cek
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={adalahAdmin ? 'hidden min-[400px]:flex items-center' : 'flex items-center'}>
            <ThemeToggleButton
              size="sm"
              className="max-sm:w-[56px] max-sm:h-[25px] sm:w-[62px] sm:h-[28px] 2xl:w-[68px] 2xl:h-[29px]"
            />
          </div>

          <div id="top-role-action-area" className="flex items-center gap-1 sm:gap-1.5 xl:gap-2">
            {adalahAdmin ? (
              <>
                <button
                  type="button"
                  onClick={onTambahBerkas}
                  aria-label="Tambah Berkas Baru"
                  title="Tambah Berkas Baru"
                  className="w-9 h-9 justify-center sm:w-auto sm:h-9 2xl:h-10 sm:px-2.5 xl:px-3 2xl:px-3.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-[12px] sm:text-[12.5px] font-semibold shadow-blue-glow flex items-center gap-1.5 whitespace-nowrap transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0B1121]"
                >
                  <svg
                    className="w-4 h-4 sm:hidden shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2.4"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  <span className="hidden sm:inline 2xl:hidden">+ Tambah</span>
                  <span className="hidden 2xl:inline">+ Tambah Berkas</span>
                </button>
                <button
                  id="btn-top-logout-admin"
                  type="button"
                  onClick={onKeluarSesi}
                  title="Keluar dari Dashboard Admin"
                  aria-label="Keluar Admin"
                  className="w-9 h-9 justify-center sm:w-9 sm:px-0 2xl:w-auto 2xl:h-10 2xl:px-3 rounded-xl bg-[#F4F7FB] dark:bg-[#131B31] hover:bg-rose-50 dark:hover:bg-rose-500/15 border border-slate-200/70 dark:border-slate-700/60 hover:border-rose-200 dark:hover:border-rose-400/40 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0B1121]"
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
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                  <span className="hidden 2xl:inline">Keluar</span>
                </button>
              </>
            ) : (
              <button
                id="btn-top-login-admin"
                type="button"
                onClick={onBukaLoginAdmin}
                className="h-9 2xl:h-10 px-2.5 sm:px-3.5 rounded-xl bg-navy-950 dark:bg-brand-blue hover:bg-slate-800 dark:hover:bg-brand-blueDark text-white text-[11.5px] sm:text-[12.5px] font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-smooth shadow-xs dark:shadow-blue-glow"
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
                    d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                  />
                </svg>
                <span className="sm:hidden">Admin</span>
                <span className="hidden sm:inline">Login Admin</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
