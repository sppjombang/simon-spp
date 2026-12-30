'use client';

import React, {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import LoginOverlay from '@/components/LoginOverlay';
import Sidebar from '@/components/Sidebar';
import SyncAnomalyPopup from '@/components/SyncAnomalyPopup';
import SyncReviewModal from '@/components/SyncReviewModal';
import TopHeader from '@/components/TopHeader';
import { invalidateClientDataCache } from '@/lib/client-data-cache';
import { hitungRingkasanTemuanSync } from '@/lib/sync-summary';
import type {
  HalamanAktif,
  LaporanTemuanSync,
  Peran,
  RiwayatUnggahanItem,
  StatistikData,
} from '@/types/simon';

function hitungJumlahTemuanSync(laporan?: LaporanTemuanSync | null): number {
  return hitungRingkasanTemuanSync(laporan).total;
}

const ROUTE_MAP: Record<HalamanAktif, string> = {
  beranda: '/',
  pantau: '/pantau',
  rekap: '/rekap',
  peta: '/peta',
  grafik: '/grafik',
  kelola: '/admin/kelola',
  spk: '/admin/spk',
  unggah: '/admin/unggah',
  riwayat: '/admin/riwayat',
  perubahan: '/admin/perubahan',
  atur: '/admin/atur',
  kolom: '/admin/kolom',
};

function pathnameToHalaman(pathname: string): HalamanAktif {
  if (pathname.startsWith('/admin/beranda')) return 'beranda';
  if (pathname.startsWith('/admin/pantau')) return 'pantau';
  if (pathname.startsWith('/admin/rekap')) return 'rekap';
  if (pathname.startsWith('/admin/peta')) return 'peta';
  if (pathname.startsWith('/admin/grafik')) return 'grafik';
  if (pathname.startsWith('/pantau')) return 'pantau';
  if (pathname.startsWith('/rekap')) return 'rekap';
  if (pathname.startsWith('/peta')) return 'peta';
  if (pathname.startsWith('/grafik')) return 'grafik';
  if (pathname.startsWith('/admin/kelola')) return 'kelola';
  if (pathname.startsWith('/admin/spk')) return 'spk';
  if (pathname.startsWith('/admin/unggah')) return 'unggah';
  if (pathname.startsWith('/admin/riwayat')) return 'riwayat';
  if (pathname.startsWith('/admin/perubahan')) return 'perubahan';
  if (pathname.startsWith('/admin/atur')) return 'atur';
  if (pathname.startsWith('/admin/kolom')) return 'kolom';
  return 'beranda';
}

const EMPTY_STATS: StatistikData = {
  total: 0,
  perStatus: {},
  ganda: 0,
  janggal: 0,
  lebih14: 0,
  tidakDiUnggahan: 0,
};

export interface GoogleSheetAutoSyncMeta {
  configured: boolean;
  enabled: boolean;
  intervalMinutes: number;
  lastAutoSyncAtISO: string | null;
  terakhirTarik: string | null;
  statusSinkronTerakhir: string | null;
}

export interface ShellMeta {
  jumlahBerkas: number;
  stats: StatistikData;
  versiAktifObj?: Omit<RiwayatUnggahanItem, 'daftarBerkasSnapshot'>;
  laporanSyncTerakhir?: LaporanTemuanSync | null;
  googleSheetAutoSync?: GoogleSheetAutoSyncMeta | null;
}

interface AppShellContextValue {
  peran: Peran;
  laporanSyncTerakhir: LaporanTemuanSync | null;
  googleSheetAutoSync: GoogleSheetAutoSyncMeta | null;
  showToast: (msg: string) => void;
  setShellMeta: (meta: ShellMeta) => void;
  openLoginModal: () => void;
  openSyncReview: () => void;
  notifySyncCompleted: (
    meta?: ShellMeta | null,
    options?: { fromManual?: boolean; changed?: boolean; fallbackToast?: string }
  ) => void;
  registerTambahBerkas: (fn: (() => void) | null) => void;
  navigateTo: (halaman: HalamanAktif, query?: string) => void;
}

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) {
    throw new Error('useAppShell harus digunakan di dalam AppShell');
  }
  return ctx;
}

export default function AppShell({
  initialPeran,
  children,
}: {
  initialPeran: Peran;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tambahBerkasHandlerRef = useRef<(() => void) | null>(null);

  const [peran, setPeran] = useState<Peran>(initialPeran);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [anomaliOpen, setAnomaliOpen] = useState(false);
  const [syncReviewOpen, setSyncReviewOpen] = useState(false);
  const [syncPopupOpen, setSyncPopupOpen] = useState(false);
  const [syncPopupSeq, setSyncPopupSeq] = useState(0);
  const [syncPopupCheckedAt, setSyncPopupCheckedAt] = useState<string | null>(null);
  const [markingReviewed, setMarkingReviewed] = useState(false);
  const autoSyncBusyRef = useRef(false);
  const googleSheetAutoSyncRef = useRef<GoogleSheetAutoSyncMeta | null>(null);
  const metaWriteSeqRef = useRef(0);
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const [meta, setMeta] = useState<ShellMeta>({
    jumlahBerkas: 0,
    stats: EMPTY_STATS,
  });

  useEffect(() => {
    setPeran(initialPeran);
  }, [initialPeran]);

  const halamanAktif = useMemo(() => pathnameToHalaman(pathname), [pathname]);

  const showToast = useCallback((teks: string) => {
    setToastMsg(teks);
    setToastVisible(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastVisible(false);
    }, 3000);
  }, []);

  const setShellMeta = useCallback((nextMeta: ShellMeta) => {
    if (
      nextMeta.laporanSyncTerakhir !== undefined ||
      nextMeta.googleSheetAutoSync !== undefined
    ) {
      metaWriteSeqRef.current += 1;
    }
    setMeta((prev) => {
      const nextLaporan =
        nextMeta.laporanSyncTerakhir !== undefined
          ? nextMeta.laporanSyncTerakhir
          : prev.laporanSyncTerakhir;
      const nextAutoSync =
        nextMeta.googleSheetAutoSync !== undefined
          ? nextMeta.googleSheetAutoSync
          : prev.googleSheetAutoSync;

      if (
        prev.jumlahBerkas === nextMeta.jumlahBerkas &&
        prev.stats === nextMeta.stats &&
        prev.versiAktifObj === nextMeta.versiAktifObj &&
        prev.laporanSyncTerakhir === nextLaporan &&
        prev.googleSheetAutoSync === nextAutoSync
      ) {
        return prev;
      }

      return {
        ...nextMeta,
        laporanSyncTerakhir: nextLaporan,
        googleSheetAutoSync: nextAutoSync,
      };
    });
  }, []);

  useEffect(() => {
    googleSheetAutoSyncRef.current = meta.googleSheetAutoSync ?? null;
  }, [meta.googleSheetAutoSync]);

  const openSyncReview = useCallback(() => {
    setAnomaliOpen(false);
    setSyncPopupOpen(false);
    setSyncReviewOpen(true);
  }, []);

  const closeSyncPopup = useCallback(() => {
    setSyncPopupOpen(false);
  }, []);

  const notifySyncCompleted = useCallback(
    (
      nextMeta?: ShellMeta | null,
      options?: { fromManual?: boolean; changed?: boolean; fallbackToast?: string }
    ) => {
      if (nextMeta) {
        setShellMeta(nextMeta);
      }
      const laporan = nextMeta?.laporanSyncTerakhir ?? null;
      const totalMasalah = hitungJumlahTemuanSync(laporan);
      const harusTampilPopup =
        totalMasalah > 0 &&
        (Boolean(options?.fromManual) || Boolean(options?.changed) || !laporan?.sudahDitinjau);

      if (harusTampilPopup) {
        setSyncPopupCheckedAt(nextMeta?.googleSheetAutoSync?.terakhirTarik ?? null);
        setSyncPopupSeq((s) => s + 1);
        setSyncPopupOpen(true);
        return;
      }

      if (options?.fallbackToast) {
        showToast(options.fallbackToast);
      }
    },
    [setShellMeta, showToast]
  );

  const handleMarkSyncReviewed = useCallback(async () => {
    setMarkingReviewed(true);
    metaWriteSeqRef.current += 1;
    try {
      const res = await fetch('/api/admin/unggah/sheets/sync', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sudahDitinjau: true }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        shellMeta?: ShellMeta;
      } | null;
      if (res.ok && data?.ok && data.shellMeta) {
        setShellMeta(data.shellMeta);
        setSyncPopupOpen(false);
        showToast('Temuan sinkronisasi ditandai sudah dicek.');
      } else {
        showToast('Gagal memperbarui status tinjauan.');
      }
    } catch {
      showToast('Gagal memperbarui status tinjauan.');
    } finally {
      setMarkingReviewed(false);
    }
  }, [setShellMeta, showToast]);

  const registerTambahBerkas = useCallback((fn: (() => void) | null) => {
    tambahBerkasHandlerRef.current = fn;
  }, []);

  useEffect(() => {
    const routes =
      peran === 'ADMIN'
        ? [
            '/admin/beranda',
            '/admin/pantau',
            '/admin/rekap',
            '/admin/peta',
            '/admin/grafik',
            '/admin/kelola',
          ]
        : ['/', '/pantau', '/rekap', '/peta', '/grafik'];
    routes.forEach((route) => {
      router.prefetch(route);
    });
  }, [peran, router]);

  const navigateTo = useCallback(
    (halaman: HalamanAktif, query?: string) => {
      if (
        (halaman === 'kelola' ||
          halaman === 'unggah' ||
          halaman === 'riwayat' ||
          halaman === 'perubahan' ||
          halaman === 'atur' ||
          halaman === 'kolom') &&
        peran !== 'ADMIN'
      ) {
        showToast('Hanya Admin yang berwenang mengakses halaman ini.');
        setLoginModalOpen(true);
        setMobileSidebarOpen(false);
        return;
      }
      const base =
        peran === 'ADMIN' &&
        (halaman === 'beranda' ||
          halaman === 'pantau' ||
          halaman === 'rekap' ||
          halaman === 'peta' ||
          halaman === 'grafik')
          ? `/admin/${halaman}`
          : ROUTE_MAP[halaman] || '/';
      const targetUrl = query ? `${base}?${query}` : base;
      setMobileSidebarOpen(false);
      startTransition(() => {
        router.push(targetUrl);
      });
    },
    [peran, router, showToast]
  );

  const handleKeluarSesi = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    invalidateClientDataCache();
    setMobileSidebarOpen(false);
    showToast('Keluar dari Dashboard Admin');
    router.push('/');
    router.refresh();
  };

  const handleLoginBerhasil = () => {
    invalidateClientDataCache();
    setLoginModalOpen(false);
    showToast('Berhasil masuk ke Dashboard Admin');
    router.push('/admin/kelola');
    router.refresh();
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        !target.closest('#anomali-popover') &&
        !target.closest('button[aria-label="Pemeriksaan Kondisi Data"]')
      ) {
        setAnomaliOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!loginModalOpen) {
          const heroInput = document.getElementById(
            'landing-hero-search'
          ) as HTMLInputElement | null;
          if (heroInput) {
            e.preventDefault();
            heroInput.focus();
          }
        }
      } else if (e.key === 'Escape') {
        if (loginModalOpen) setLoginModalOpen(false);
        else if (anomaliOpen) setAnomaliOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [loginModalOpen, anomaliOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Hydrate metadata sinkronisasi & jalankan auto-sync berkala khusus Admin (non-blocking)
  useEffect(() => {
    if (peran !== 'ADMIN') return;
    let active = true;

    const runBackgroundAutoSync = async (syncMeta?: GoogleSheetAutoSyncMeta | null) => {
      if (!active || autoSyncBusyRef.current) return;
      if (!syncMeta?.configured || !syncMeta.enabled) return;
      const intervalMs = Math.max(1, syncMeta.intervalMinutes || 15) * 60_000;
      const lastMs = syncMeta.lastAutoSyncAtISO ? Date.parse(syncMeta.lastAutoSyncAtISO) : 0;
      if (lastMs && Number.isFinite(lastMs) && Date.now() - lastMs < intervalMs) {
        return;
      }

      autoSyncBusyRef.current = true;
      metaWriteSeqRef.current += 1;
      try {
        const res = await fetch('/api/admin/unggah/sheets/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force: false }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          skipped?: boolean;
          changed?: boolean;
          message?: string;
          shellMeta?: ShellMeta;
        } | null;
        if (!active || !data) return;
        if (data.skipped) {
          if (data.shellMeta) {
            setShellMeta(data.shellMeta);
          }
          return;
        }
        if (res.ok && data.ok) {
          if (data.changed) {
            invalidateClientDataCache();
            window.dispatchEvent(
              new CustomEvent('simon:sheets-synced', { detail: data.shellMeta ?? null })
            );
          }
          notifySyncCompleted(data.shellMeta ?? null, {
            changed: Boolean(data.changed),
            fallbackToast: data.changed
              ? data.message || 'Data Google Sheets diperbarui otomatis.'
              : undefined,
          });
        }
      } catch {
        // Jangan ganggu pengguna jika koneksi internet sementara terputus
      } finally {
        autoSyncBusyRef.current = false;
      }
    };

    const bootTimer = setTimeout(async () => {
      const seqBefore = metaWriteSeqRef.current;
      try {
        const res = await fetch('/api/admin/unggah/sheets/sync', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          shellMeta?: ShellMeta;
        } | null;
        if (active && data?.ok && data.shellMeta && metaWriteSeqRef.current === seqBefore) {
          setShellMeta(data.shellMeta);
          void runBackgroundAutoSync(data.shellMeta.googleSheetAutoSync ?? null);
        }
      } catch {
        // abaikan jika gagal memuat status awal
      }
    }, 1200);

    const intervalTimer = setInterval(() => {
      void runBackgroundAutoSync(googleSheetAutoSyncRef.current);
    }, 20_000);

    return () => {
      active = false;
      clearTimeout(bootTimer);
      clearInterval(intervalTimer);
    };
  }, [peran, setShellMeta, notifySyncCompleted]);

  const ctxValue = useMemo<AppShellContextValue>(
    () => ({
      peran,
      laporanSyncTerakhir: meta.laporanSyncTerakhir ?? null,
      googleSheetAutoSync: meta.googleSheetAutoSync ?? null,
      showToast,
      setShellMeta,
      openLoginModal: () => setLoginModalOpen(true),
      openSyncReview,
      notifySyncCompleted,
      registerTambahBerkas,
      navigateTo,
    }),
    [
      peran,
      meta.laporanSyncTerakhir,
      meta.googleSheetAutoSync,
      showToast,
      setShellMeta,
      openSyncReview,
      notifySyncCompleted,
      registerTambahBerkas,
      navigateTo,
    ]
  );

  return (
    <AppShellContext.Provider value={ctxValue}>
      <div
        id="atrbpn-center-watermark"
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-y-0 left-0 right-0 z-[25] flex items-center justify-center overflow-hidden"
      >
        <div className="relative flex items-center justify-center">
          <div
            className="absolute w-[440px] h-[440px] sm:w-[540px] sm:h-[540px] rounded-full opacity-35 blur-3xl"
            style={{
              background:
                'radial-gradient(circle, rgba(37, 124, 255, 0.18) 0%, rgba(229, 160, 0, 0.14) 48%, rgba(255, 255, 255, 0) 74%)',
            }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/logo-atrbpn.png"
            alt=""
            className="atrbpn-watermark-img relative w-[290px] sm:w-[370px] lg:w-[430px] h-auto object-contain opacity-[0.095] dark:opacity-[0.055] drop-shadow-[0_12px_28px_rgba(10,37,71,0.12)]"
          />
        </div>
      </div>

      <div id="app-shell" className="relative z-10 flex min-h-screen w-full">
        <Sidebar
          peran={peran}
          desktopFixed={false}
          halamanAktif={halamanAktif}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onPindahHalaman={(h) => navigateTo(h)}
          onKembaliKeUtama={() => navigateTo('beranda')}
          onBukaLoginAdmin={() => {
            setMobileSidebarOpen(false);
            setLoginModalOpen(true);
          }}
          onKeluarSesi={handleKeluarSesi}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <TopHeader
            peran={peran}
            halamanAktif={halamanAktif}
            stats={meta.stats}
            anomaliOpen={anomaliOpen}
            laporanSync={meta.laporanSyncTerakhir ?? null}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            onPindahHalaman={(h) => navigateTo(h)}
            onKembaliKeUtama={() => navigateTo('beranda')}
            onToggleAnomali={() => setAnomaliOpen((o) => !o)}
            onSelectKondisiAnomali={(kode) => {
              setAnomaliOpen(false);
              const pantauBase = peran === 'ADMIN' ? '/admin/pantau' : '/pantau';
              router.push(`${pantauBase}?kondisi=${encodeURIComponent(kode)}`);
            }}
            onBukaTinjauSync={openSyncReview}
            onTandaiSyncDitinjau={handleMarkSyncReviewed}
            onTambahBerkas={() => {
              if (tambahBerkasHandlerRef.current) {
                tambahBerkasHandlerRef.current();
              } else {
                router.push('/admin/kelola?tambah=1');
              }
            }}
            onBukaLoginAdmin={() => setLoginModalOpen(true)}
            onKeluarSesi={handleKeluarSesi}
          />

          <main className="px-3 sm:px-6 lg:px-8 max-w-[1380px] py-4 sm:py-6 w-full mx-auto flex-1">
            {children}
          </main>

          <footer className="border-t border-slate-200/70 dark:border-slate-800/80 bg-white/70 dark:bg-[#0B1121]/75 mt-6 transition-colors">
            <div className="px-4 sm:px-6 lg:px-8 max-w-[1380px] mx-auto py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-slate-400 text-center sm:text-left">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                SIMON SPP — Sistem Monitoring Berkas OPNAME ATR/BPN Kab. Jombang
              </span>
              <span className="tabular-nums">
                {`${meta.jumlahBerkas.toLocaleString('id-ID')} berkas terpantau`}
              </span>
            </div>
          </footer>
        </div>
      </div>

      <LoginOverlay
        open={loginModalOpen}
        onTutup={() => setLoginModalOpen(false)}
        onLoginBerhasil={handleLoginBerhasil}
      />

      <SyncReviewModal
        open={syncReviewOpen}
        laporan={meta.laporanSyncTerakhir ?? null}
        markingReviewed={markingReviewed}
        onClose={() => setSyncReviewOpen(false)}
        onMarkReviewed={handleMarkSyncReviewed}
        onCariDiPantau={(query) => {
          setSyncReviewOpen(false);
          router.push(`/admin/pantau?q=${encodeURIComponent(query)}`);
        }}
        onFilterKondisiDiPantau={(kondisi) => {
          setSyncReviewOpen(false);
          router.push(`/admin/pantau?kondisi=${encodeURIComponent(kondisi)}`);
        }}
        onBukaAturNama={() => {
          setSyncReviewOpen(false);
          router.push('/admin/atur');
        }}
      />

      {peran === 'ADMIN' && (
        <SyncAnomalyPopup
          open={syncPopupOpen}
          triggerSeq={syncPopupSeq}
          autoDismissMs={5000}
          laporan={meta.laporanSyncTerakhir ?? null}
          checkedAtText={syncPopupCheckedAt}
          markingReviewed={markingReviewed}
          onClose={closeSyncPopup}
          onOpenFullReview={openSyncReview}
          onMarkReviewed={handleMarkSyncReviewed}
          onCariDiPantau={(query) => {
            setSyncPopupOpen(false);
            router.push(`/admin/pantau?q=${encodeURIComponent(query)}`);
          }}
          onFilterKondisiDiPantau={(kondisi) => {
            setSyncPopupOpen(false);
            router.push(`/admin/pantau?kondisi=${encodeURIComponent(kondisi)}`);
          }}
        />
      )}

      <div
        id="toast-msg"
        className={`fixed bottom-4 inset-x-3 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:max-w-md z-50 bg-navy-950 dark:bg-[#131C33] dark:border dark:border-slate-700/70 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-xl text-center sm:text-left transition-all duration-300 ${
          toastVisible
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        {toastMsg}
      </div>
    </AppShellContext.Provider>
  );
}
